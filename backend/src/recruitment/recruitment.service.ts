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
import { scoreMatch } from './match';

const ANALYSIS_SYSTEM = `You analyze recruitment text for QUITIN.
Use only facts present in the source the user provides.
If a detail is absent, say it is not in the source. Never invent employers, degrees, skills, or dates.
Respond in plain sentences and short bullet lists. Do not reject a candidate.`;

@Injectable()
export class RecruitmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: DocumentsService,
    private readonly ai: AiService,
  ) {}

  async analyzeCv(userId: string, documentId: string) {
    await this.assertRole(userId, UserRole.JOBSEEKER);
    const extracted = await this.documents.readText(userId, documentId);
    return this.report(extracted.name, extracted.text, null);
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
    const extracted = cv ? await this.documents.readText(userId, cv.id) : { name: 'Profile only', text: '' };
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

  async recommendJobs(userId: string) {
    await this.assertRole(userId, UserRole.JOBSEEKER);
    const source = await this.candidateSource(userId);
    const jobs = await this.prisma.job.findMany({
      where: { status: JobStatus.OPEN },
      orderBy: { createdAt: 'desc' },
      take: 40,
      select: {
        id: true,
        title: true,
        description: true,
        location: true,
        type: true,
        company: {
          select: { username: true, profile: { select: { company: true, avatarUrl: true } } },
        },
      },
    });
    const ranked = jobs
      .map((job) => ({
        job,
        match: scoreMatch(source, `${job.title}\n${job.description}`),
      }))
      .sort((a, b) => b.match.score - a.match.score)
      .slice(0, 8);
    return {
      sourceReady: source.trim().length > 40,
      jobs: ranked.map((item) => ({
        id: item.job.id,
        title: item.job.title,
        location: item.job.location,
        type: item.job.type,
        company: item.job.company.profile?.company || item.job.company.username,
        avatarUrl: item.job.company.profile?.avatarUrl ?? null,
        score: item.match.score,
        matched: item.match.matched,
        missing: item.match.missing,
        why: explain(item.match.matched, item.match.missing),
      })),
    };
  }

  async rankApplicants(userId: string, jobId: string) {
    await this.assertRole(userId, UserRole.COMPANY);
    const job = await this.prisma.job.findUnique({
      where: { id: jobId },
      select: { companyId: true, title: true, description: true },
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
    const jobText = `${job.title}\n${job.description}`;
    const ranked = [];
    for (const application of applications) {
      const cv = application.documents[0];
      let cvText = '';
      if (cv) {
        const extracted = await this.documents.readText(userId, cv.id);
        cvText = extracted.text;
      }
      const profileText = [
        application.applicant.profile?.headline,
        application.applicant.profile?.bio,
        ...(application.applicant.profile?.skills.map((skill) => skill.name) ?? []),
      ]
        .filter(Boolean)
        .join(' ');
      const match = scoreMatch(`${cvText}\n${profileText}`, jobText);
      ranked.push({
        applicationId: application.id,
        username: application.applicant.username,
        headline: application.applicant.profile?.headline ?? null,
        avatarUrl: application.applicant.profile?.avatarUrl ?? null,
        status: application.status,
        score: match.score,
        matched: match.matched,
        missing: match.missing,
        why: explain(match.matched, match.missing),
        hasCv: Boolean(cv),
      });
    }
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
            company: { select: { username: true, profile: { select: { company: true, avatarUrl: true } } } },
          },
        },
      },
    });
    return { jobs: rows.map((row) => row.job) };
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

  private async report(name: string, text: string, jobText: string | null) {
    const readable = text.trim().length >= 40;
    const signals = {
      email: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text),
      phone: /(?:\+?\d[\d\s().-]{7,}\d)/.test(text),
      education: /\b(education|university|bachelor|master|degree|phd)\b/i.test(text),
      experience: /\b(experience|engineer|developer|manager|intern|worked)\b/i.test(text),
    };
    const missing = readable
      ? Object.entries(signals)
          .filter(([, present]) => !present)
          .map(([key]) => key)
      : ['readable text'];
    const match = jobText ? scoreMatch(text, jobText) : null;
    const prompt = readable
      ? [
          `Document: ${name}`,
          jobText ? `Job:\n${jobText.slice(0, 4000)}` : 'No job was provided. Review the CV on its own.',
          `Source text:\n${text.slice(0, 8000)}`,
          'Cover quality, missing sections, writing issues you can see, and ATS keywords that are actually present.',
        ].join('\n\n')
      : 'The file had no extractable text. Say that a scanned PDF cannot be analyzed and do not guess its contents.';
    const narrative = await this.narrate(ANALYSIS_SYSTEM, prompt);
    return {
      documentName: name,
      readable,
      signals,
      missing,
      match,
      preview: text.slice(0, 1200),
      narrative,
    };
  }

  private async narrate(system: string, prompt: string) {
    try {
      const text = await this.ai.completePrompt(system, prompt);
      return { available: true, text, error: null as string | null };
    } catch (err) {
      return {
        available: false,
        text: null as string | null,
        error: err instanceof Error ? err.message : 'AI is unavailable',
      };
    }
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
            experiences: { select: { title: true, description: true } },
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
    let cvText = '';
    const cv = user?.documents[0];
    if (cv) {
      const extracted = await this.documents.readText(userId, cv.id);
      cvText = extracted.text;
    }
    return [
      cvText,
      user?.profile?.headline,
      user?.profile?.bio,
      ...(user?.profile?.skills.map((skill) => skill.name) ?? []),
      ...(user?.profile?.experiences.map((item) => `${item.title} ${item.description ?? ''}`) ?? []),
    ]
      .filter(Boolean)
      .join('\n');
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

function explain(matched: string[], missing: string[]) {
  const hit = matched.length ? `Matches words in your materials: ${matched.slice(0, 8).join(', ')}.` : 'No shared keywords were found.';
  const gap = missing.length ? ` Not found in the profile or CV: ${missing.slice(0, 8).join(', ')}.` : '';
  return `${hit}${gap}`;
}
