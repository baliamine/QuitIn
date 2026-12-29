import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ApplicationStatus, JobStatus, UserRole } from '@prisma/client';
import { AiService } from '../ai/ai.service';
import { DocumentsService } from '../documents/documents.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  buildCvProfile,
  CV_EXTRACT_SYSTEM,
  type CvProfile,
  fitJob,
  narrativeFrom,
  sectionFlags,
} from './cv-profile';

const ANALYSIS_SYSTEM = `You analyze recruitment text for QUITIN.
Use only facts present in the source the user provides.
If a detail is absent, say it is not in the source. Never invent employers, degrees, skills, or dates.
Respond in plain sentences and short bullet lists. Do not reject a candidate.`;

@Injectable()
export class RecruitmentService {
  private readonly profileCache = new Map<string, { at: number; profile: CvProfile }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: DocumentsService,
    private readonly ai: AiService,
  ) {}

  async analyzeCv(userId: string, documentId: string, fast = false) {
    await this.assertRole(userId, UserRole.JOBSEEKER);
    const extracted = await this.documents.readText(userId, documentId);
    return this.report(extracted.name, extracted.text, null, fast);
  }

  async improveCv(userId: string, documentId: string, section: 'summary' | 'experience' | 'skills') {
    await this.assertRole(userId, UserRole.JOBSEEKER);
    const extracted = await this.documents.readText(userId, documentId);
    if (extracted.text.trim().length < 40) {
      throw new BadRequestException('This CV has no extractable text to rewrite.');
    }
    const ask = {
      summary: 'Rewrite a professional summary using only facts in the CV. Do not add employers, dates, or skills that are absent.',
      experience: 'Rewrite experience bullets using only facts in the CV. Do not invent metrics, employers, or dates.',
      skills: 'List skills that are explicitly present in the CV. Do not add skills that are not written there.',
    }[section];
    const narrative = await this.narrate(
      ANALYSIS_SYSTEM,
      `${ask}\n\nCV text:\n${extracted.text.slice(0, 8000)}`,
    );
    return { section, narrative };
  }

  async analyzeApplication(userId: string, applicationId: string) {
    await this.assertRole(userId, UserRole.COMPANY);
    const application = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
      include: {
        job: { select: { companyId: true, title: true, description: true } },
        documents: { where: { kind: 'CV' }, orderBy: { createdAt: 'desc' }, take: 1 },
        applicant: {
          select: {
            profile: {
              select: {
                headline: true,
                bio: true,
                skills: { select: { name: true } },
              },
            },
          },
        },
      },
    });
    if (!application || application.job.companyId !== userId) {
      throw new NotFoundException('Application not found');
    }
    if (application.status === ApplicationStatus.DRAFT) {
      throw new NotFoundException('Application not found');
    }
    const cv = application.documents[0];
    const extracted = cv
      ? await this.safeText(userId, cv.id, 'Profile only')
      : { name: 'Profile only', text: '' };
    const profileText = [
      application.applicant.profile?.headline,
      application.applicant.profile?.bio,
      ...(application.applicant.profile?.skills.map((skill) => skill.name) ?? []),
    ]
      .filter(Boolean)
      .join('\n');
    const source = [extracted.text, profileText].filter(Boolean).join('\n');
    const jobText = `${application.job.title}\n${application.job.description}`;
    const report = await this.report(extracted.name, source, jobText);
    return { ...report, advisory: 'This report is advisory. It does not change the application status.' };
  }

  async recommendJobs(userId: string, documentId?: string, fast = false) {
    await this.assertRole(userId, UserRole.JOBSEEKER);
    const latest = documentId ? null : await this.documents.latestCv(userId);
    const extracted = documentId
      ? await this.documents.readText(userId, documentId)
      : latest
        ? await this.documents.readText(userId, latest.id)
        : null;
    const source = extracted?.text
      ? [extracted.text, await this.profileSource(userId)].filter(Boolean).join('\n')
      : await this.candidateSource(userId);
    const profile = fast ? this.localProfile(source) : await this.profileFor(source);
    const jobs = await this.prisma.job.findMany({
      where: { status: JobStatus.OPEN },
      orderBy: { createdAt: 'desc' },
      take: 60,
      select: {
        id: true,
        title: true,
        description: true,
        location: true,
        type: true,
        salaryMin: true,
        salaryMax: true,
        company: {
          select: { username: true, profile: { select: { company: true, avatarUrl: true } } },
        },
      },
    });
    const ranked = jobs
      .map((job) => ({
        job,
        fit: fitJob(profile, job, source),
      }))
      .sort((a, b) => b.fit.score - a.fit.score);
    return {
      sourceReady: source.trim().length > 40 && profile.isCv,
      documentId: documentId ?? latest?.id ?? null,
      documentName: extracted?.name ?? latest?.name ?? null,
      refined: !fast && Boolean(profile.provider),
      profile,
      jobs: ranked.map((item) => ({
        id: item.job.id,
        title: item.job.title,
        location: item.job.location,
        type: item.job.type,
        salaryMin: item.job.salaryMin,
        salaryMax: item.job.salaryMax,
        company: item.job.company.profile?.company || item.job.company.username,
        avatarUrl: item.job.company.profile?.avatarUrl ?? null,
        score: item.fit.score,
        matched: item.fit.matched,
        missing: item.fit.missing,
        why: item.fit.why,
      })),
    };
  }

  async rankApplicants(userId: string, jobId: string) {
    await this.assertRole(userId, UserRole.COMPANY);
    const job = await this.prisma.job.findUnique({
      where: { id: jobId },
      select: { companyId: true, title: true, description: true, location: true },
    });
    if (!job) throw new NotFoundException('Job not found');
    if (job.companyId !== userId) throw new ForbiddenException('You do not own this job offer');
    const applications = await this.prisma.jobApplication.findMany({
      where: { jobId, status: { not: ApplicationStatus.DRAFT } },
      take: 50,
      orderBy: { createdAt: 'desc' },
      include: {
        documents: { where: { kind: 'CV' }, orderBy: { createdAt: 'desc' }, take: 1 },
        applicant: {
          select: {
            id: true,
            username: true,
            profile: {
              select: {
                avatarUrl: true,
                headline: true,
                bio: true,
                skills: { select: { name: true } },
              },
            },
          },
        },
      },
    });
    const ranked = await Promise.all(
      applications.map(async (application) => {
        const cv = application.documents[0];
        const cvText = cv ? (await this.safeText(userId, cv.id)).text : '';
        const profileText = [
          application.applicant.profile?.headline,
          application.applicant.profile?.bio,
          ...(application.applicant.profile?.skills.map((skill) => skill.name) ?? []),
        ]
          .filter(Boolean)
          .join(' ');
        const source = `${cvText}\n${profileText}`;
        const local = buildCvProfile('', source);
        const match = fitJob(local, { title: job.title, description: job.description, location: job.location }, source);
        return {
          applicationId: application.id,
          candidateId: application.applicant.id,
          username: application.applicant.username,
          headline: application.applicant.profile?.headline ?? null,
          avatarUrl: application.applicant.profile?.avatarUrl ?? null,
          status: application.status,
          score: match.score,
          matched: match.matched,
          missing: match.missing,
          why: match.why,
          hasCv: Boolean(cv),
        };
      }),
    );
    ranked.sort((a, b) => b.score - a.score);
    return { jobId, title: job.title, applicants: ranked, advisory: 'Ranking is advisory and does not reject anyone.' };
  }

  async assist(
    userId: string,
    input: { task: string; jobId?: string; applicationId?: string; text?: string },
  ) {
    await this.assertRole(userId, UserRole.COMPANY);
    const task = input.task;
    if (task === 'activity') {
      const grouped = await this.prisma.jobApplication.groupBy({
        by: ['status'],
        where: { job: { companyId: userId }, status: { not: ApplicationStatus.DRAFT } },
        _count: true,
      });
      const counts = Object.fromEntries(grouped.map((row) => [row.status, row._count]));
      const narrative = await this.narrate(
        ANALYSIS_SYSTEM,
        `Summarize these exact application counts. Do not change the numbers.\n${JSON.stringify(counts)}`,
      );
      return { counts, narrative };
    }

    if (task === 'improve_job' || task === 'screening_questions') {
      const job = await this.ownedJob(userId, input.jobId);
      const source = input.text?.trim() || `${job.title}\n${job.description}`;
      const ask =
        task === 'improve_job'
          ? 'Rewrite this job description so it is clearer. Do not add requirements that are not already present.\n\n' +
            source
          : 'Suggest up to five screening questions that can be answered from this job description. Do not add new requirements.\n\n' +
            source;
      return { narrative: await this.narrate(ANALYSIS_SYSTEM, ask) };
    }

    if (task === 'summarize_application' || task === 'interview_questions') {
      if (!input.applicationId) throw new BadRequestException('Choose an application');
      const report = await this.analyzeApplication(userId, input.applicationId);
      const ask =
        task === 'summarize_application'
          ? `Summarize this candidate using only the extracted text. If text is empty, say the CV could not be read.\n\n${report.preview}`
          : `Suggest interview questions from the job and the candidate text below. Do not claim the candidate has a skill unless it appears in the text.\n\nJob terms matched: ${report.match?.matched.join(', ')}\n\n${report.preview}`;
      return { report, narrative: await this.narrate(ANALYSIS_SYSTEM, ask) };
    }

    throw new BadRequestException('Unknown assistant task');
  }

  async saveJob(userId: string, jobId: string) {
    await this.assertRole(userId, UserRole.JOBSEEKER);
    const job = await this.prisma.job.findUnique({ where: { id: jobId }, select: { id: true } });
    if (!job) throw new NotFoundException('Job not found');
    await this.prisma.savedJob.upsert({
      where: { userId_jobId: { userId, jobId } },
      create: { userId, jobId },
      update: {},
    });
    return { saved: true };
  }

  async unsaveJob(userId: string, jobId: string) {
    await this.assertRole(userId, UserRole.JOBSEEKER);
    await this.prisma.savedJob.deleteMany({ where: { userId, jobId } });
    return { saved: false };
  }

  async listSavedJobs(userId: string) {
    await this.assertRole(userId, UserRole.JOBSEEKER);
    const rows = await this.prisma.savedJob.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        job: {
          include: {
            company: {
              select: {
                id: true,
                username: true,
                profile: { select: { company: true, avatarUrl: true, headline: true, location: true, industry: true } },
              },
            },
            applications: {
              where: { applicantId: userId },
              select: { id: true, status: true },
              take: 1,
            },
          },
        },
      },
    });
    return {
      jobs: rows.map((row) => {
        const { applications, ...job } = row.job;
        return {
          ...job,
          savedAt: row.createdAt.toISOString(),
          myApplication: applications[0] ?? null,
        };
      }),
    };
  }

  async saveCandidate(userId: string, candidateId: string) {
    await this.assertRole(userId, UserRole.COMPANY);
    if (candidateId === userId) throw new BadRequestException('Choose a candidate');
    const candidate = await this.prisma.user.findUnique({
      where: { id: candidateId },
      select: { role: true },
    });
    if (!candidate || candidate.role !== UserRole.JOBSEEKER) {
      throw new NotFoundException('Candidate not found');
    }
    await this.prisma.savedCandidate.upsert({
      where: { companyId_candidateId: { companyId: userId, candidateId } },
      create: { companyId: userId, candidateId },
      update: {},
    });
    return { saved: true };
  }

  async unsaveCandidate(userId: string, candidateId: string) {
    await this.assertRole(userId, UserRole.COMPANY);
    await this.prisma.savedCandidate.deleteMany({ where: { companyId: userId, candidateId } });
    return { saved: false };
  }

  async listSavedCandidates(userId: string) {
    await this.assertRole(userId, UserRole.COMPANY);
    const rows = await this.prisma.savedCandidate.findMany({
      where: { companyId: userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        candidate: {
          select: {
            id: true,
            username: true,
            profile: { select: { avatarUrl: true, headline: true, location: true } },
          },
        },
      },
    });
    return { candidates: rows.map((row) => row.candidate) };
  }

  private async report(name: string, text: string, jobText: string | null, fast = false) {
    const readable = text.trim().length >= 40;
    const profile = fast ? this.localProfile(text) : await this.profileFor(text);
    const signals = sectionFlags(profile);
    const missing = readable
      ? Object.entries(signals)
          .filter(([, present]) => !present)
          .map(([key]) => key)
      : ['readable text'];
    const fit = jobText
      ? fitJob(
          profile,
          { title: jobText.split('\n')[0] ?? 'Role', description: jobText, location: '' },
          text,
        )
      : null;
    return {
      documentName: name,
      readable,
      signals,
      missing,
      match: fit
        ? { score: fit.score, matched: fit.matched, missing: fit.missing, basis: fit.why }
        : null,
      preview: text.slice(0, 1500),
      highlights: profile.skills.slice(0, 30),
      narrative: {
        available: Boolean(narrativeFrom(profile)),
        text: narrativeFrom(profile) || null,
        error: profile.provider
          ? null
          : readable
            ? 'The model did not answer, so these fields were read from the file text.'
            : 'This file has no text layer. A scanned image cannot be analyzed.',
        provider: profile.provider,
      },
      profile,
    };
  }

  private localProfile(text: string): CvProfile {
    return buildCvProfile('', text);
  }

  private async profileFor(text: string): Promise<CvProfile> {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean.length < 40) return buildCvProfile('', text);
    const key = `${clean.length}:${clean.slice(0, 180)}:${clean.slice(-80)}`;
    const hit = this.profileCache.get(key);
    if (hit && Date.now() - hit.at < (hit.profile.provider ? 15 * 60 * 1000 : 60 * 1000)) {
      return hit.profile;
    }
    let profile: CvProfile;
    try {
      const result = await this.ai.completeRecruitment(
        CV_EXTRACT_SYSTEM,
        `CV text:\n${text.slice(0, 14000)}`,
        true,
      );
      profile = buildCvProfile(result.text, text);
      profile.provider = result.provider;
      if (profile.extractedBy === 'text') profile.provider = null;
    } catch {
      profile = buildCvProfile('', text);
    }
    this.profileCache.set(key, { at: Date.now(), profile });
    if (this.profileCache.size > 40) {
      const oldest = this.profileCache.keys().next().value;
      if (oldest) this.profileCache.delete(oldest);
    }
    return profile;
  }

  private async narrate(system: string, prompt: string) {
    try {
      const result = await this.ai.completeRecruitment(system, prompt);
      return { available: true, text: result.text, error: null as string | null, provider: result.provider };
    } catch (err) {
      return {
        available: false,
        text: null as string | null,
        error: err instanceof Error ? err.message : 'AI is unavailable',
        provider: null as string | null,
      };
    }
  }

  private async profileSource(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        profile: {
          select: {
            headline: true,
            bio: true,
            skills: { select: { name: true } },
            experiences: { select: { title: true, company: true, description: true } },
            educations: { select: { school: true, degree: true, fieldOfStudy: true } },
          },
        },
      },
    });
    return [
      user?.profile?.headline,
      user?.profile?.bio,
      ...(user?.profile?.skills.map((skill) => skill.name) ?? []),
      ...(user?.profile?.experiences.map((item) => `${item.title} ${item.company} ${item.description ?? ''}`) ?? []),
      ...(user?.profile?.educations.map((item) => `${item.school} ${item.degree ?? ''} ${item.fieldOfStudy ?? ''}`) ?? []),
    ]
      .filter(Boolean)
      .join('\n');
  }

  private async candidateSource(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        profile: {
          select: {
            headline: true,
            bio: true,
            skills: { select: { name: true } },
            experiences: { select: { title: true, company: true, description: true } },
            educations: { select: { school: true, degree: true, fieldOfStudy: true } },
          },
        },
        documents: {
          where: { kind: 'CV' },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true },
        },
      },
    });
    const cv = user?.documents[0];
    const cvText = cv ? (await this.safeText(userId, cv.id)).text : '';
    return [
      cvText,
      user?.profile?.headline,
      user?.profile?.bio,
      ...(user?.profile?.skills.map((skill) => skill.name) ?? []),
      ...(user?.profile?.experiences.map((item) => `${item.title} ${item.company} ${item.description ?? ''}`) ?? []),
      ...(user?.profile?.educations.map((item) => `${item.school} ${item.degree ?? ''} ${item.fieldOfStudy ?? ''}`) ?? []),
    ]
      .filter(Boolean)
      .join('\n');
  }

  private async safeText(userId: string, documentId: string, fallbackName = '') {
    try {
      return await this.documents.readText(userId, documentId);
    } catch {
      return { name: fallbackName, mimeType: '', text: '' };
    }
  }

  private async ownedJob(userId: string, jobId?: string) {
    if (!jobId) throw new BadRequestException('Choose a job');
    const job = await this.prisma.job.findUnique({
      where: { id: jobId },
      select: { id: true, companyId: true, title: true, description: true },
    });
    if (!job) throw new NotFoundException('Job not found');
    if (job.companyId !== userId) throw new ForbiddenException('You do not own this job offer');
    return job;
  }

  private async assertRole(userId: string, role: UserRole) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (user?.role !== role) throw new ForbiddenException('You do not have access to this action');
  }
}
