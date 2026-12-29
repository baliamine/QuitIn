import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ApplicationStatus,
  AttachmentType,
  JobStatus,
  NotificationType,
  Prisma,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { APPLICATION_UPDATED, notificationEvents } from '../notifications/notification-events';
import { DocumentsService } from '../documents/documents.service';
import { MailQueueService } from '../mail/mail-queue.service';
import { pageParams } from '../common/pagination';
import { searchTokens } from '../common/search-text';
import { assertTransition, COMPANY_TRANSITIONS } from './transitions';
import {
  ApplicationMessageDto,
  BulkStatusDto,
  ReviewApplicationDto,
  SaveDraftDto,
} from './dto/application.dto';

const ACTIVE: ApplicationStatus[] = [
  ApplicationStatus.PENDING,
  ApplicationStatus.REVIEWED,
  ApplicationStatus.SHORTLISTED,
  ApplicationStatus.INTERVIEW,
  ApplicationStatus.INTERVIEW_COMPLETED,
  ApplicationStatus.ACCEPTED,
];

const APPLICATION_INCLUDE = {
  job: {
    select: {
      id: true,
      title: true,
      location: true,
      type: true,
      status: true,
      companyId: true,
      company: {
        select: {
          id: true,
          username: true,
          email: true,
          profile: { select: { avatarUrl: true, company: true, headline: true } },
        },
      },
      screeningQuestions: {
        orderBy: { position: 'asc' as const },
        select: { id: true, prompt: true, required: true, position: true },
      },
    },
  },
  applicant: {
    select: {
      id: true,
      username: true,
      email: true,
      profile: {
        select: {
          avatarUrl: true,
          headline: true,
          bio: true,
          location: true,
          skills: { select: { id: true, name: true } },
          experiences: { orderBy: { startDate: 'desc' as const } },
          educations: { orderBy: { startDate: 'desc' as const } },
        },
      },
    },
  },
  documents: {
    select: { id: true, kind: true, name: true, mimeType: true, size: true, createdAt: true },
    orderBy: { createdAt: 'desc' as const },
  },
  screeningAnswers: { select: { questionId: true, answer: true } },
  interviews: { orderBy: { scheduledAt: 'asc' as const } },
  history: { orderBy: { createdAt: 'asc' as const } },
  notes: {
    orderBy: { createdAt: 'desc' as const },
    select: {
      id: true,
      body: true,
      createdAt: true,
      author: { select: { id: true, username: true } },
    },
  },
  conversation: { select: { id: true } },
} satisfies Prisma.JobApplicationInclude;

type LoadedApplication = Prisma.JobApplicationGetPayload<{ include: typeof APPLICATION_INCLUDE }>;

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly documents: DocumentsService,
    private readonly mailQueue: MailQueueService,
  ) {}

  async dashboard(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        role: true,
        profile: {
          select: {
            fullName: true,
            headline: true,
            company: true,
            bio: true,
            location: true,
            website: true,
            industry: true,
            companySize: true,
            foundedYear: true,
            avatarUrl: true,
            culture: true,
            benefits: true,
            skills: { select: { id: true } },
          },
        },
      },
    });
    if (!user) throw new NotFoundException('User not found');

    const week = weekRange();
    const interviewWhere: Prisma.InterviewWhereInput = {
      status: 'SCHEDULED',
      scheduledAt: { gte: week.start, lt: week.end },
      application:
        user.role === UserRole.COMPANY
          ? { job: { companyId: userId } }
          : { applicantId: userId },
    };
    const applicationWhere: Prisma.JobApplicationWhereInput =
      user.role === UserRole.COMPANY
        ? { job: { companyId: userId }, status: { in: ACTIVE } }
        : { applicantId: userId, status: { in: ACTIVE } };

    const [activeApplications, interviewsThisWeek, unreadMessages, draft, pendingJob] =
      await Promise.all([
        this.prisma.jobApplication.count({ where: applicationWhere }),
        this.prisma.interview.count({ where: interviewWhere }),
        this.prisma.message.count({
          where: {
            deletedAt: null,
            readAt: null,
            senderId: { not: userId },
            conversation: { participants: { some: { userId, deletedAt: null } } },
          },
        }),
        user.role === UserRole.JOBSEEKER
          ? this.prisma.jobApplication.findFirst({
              where: { applicantId: userId, status: ApplicationStatus.DRAFT },
              orderBy: { updatedAt: 'desc' },
              select: { id: true, currentStep: true, job: { select: { id: true, title: true } } },
            })
          : Promise.resolve(null),
        user.role === UserRole.COMPANY
          ? this.prisma.jobApplication.findFirst({
              where: { status: ApplicationStatus.PENDING, job: { companyId: userId } },
              orderBy: { createdAt: 'desc' },
              select: { jobId: true },
            })
          : Promise.resolve(null),
      ]);

    const firstName = displayFirstName(user);
    const draftPayload = draft
      ? {
          applicationId: draft.id,
          jobId: draft.job.id,
          jobTitle: draft.job.title,
          step: draft.currentStep,
        }
      : null;

    let primaryAction = { href: '/jobs', label: 'Browse jobs' };
    if (user.role === UserRole.COMPANY) {
      primaryAction = pendingJob
        ? { href: `/jobs/${pendingJob.jobId}/applicants`, label: 'Review applicants' }
        : { href: '/jobs/new', label: 'Post a job' };
    } else if (draftPayload) {
      primaryAction = {
        href: `/jobs/${draftPayload.jobId}/apply`,
        label: 'Continue your application',
      };
    } else if (activeApplications > 0) {
      primaryAction = { href: '/applications', label: 'View applications' };
    }

    const scope: Prisma.JobApplicationWhereInput =
      user.role === UserRole.COMPANY
        ? { job: { companyId: userId }, status: { not: ApplicationStatus.DRAFT } }
        : { applicantId: userId };
    const [grouped, upcoming, recent, openJobs] = await Promise.all([
      this.prisma.jobApplication.groupBy({
        by: ['status'],
        where: scope,
        _count: true,
      }),
      this.prisma.interview.findMany({
        where: {
          status: 'SCHEDULED',
          scheduledAt: { gte: new Date() },
          application:
            user.role === UserRole.COMPANY
              ? { job: { companyId: userId } }
              : { applicantId: userId },
        },
        orderBy: { scheduledAt: 'asc' },
        take: 5,
        select: {
          id: true,
          scheduledAt: true,
          endsAt: true,
          timezone: true,
          format: true,
          response: true,
          location: true,
          meetingUrl: true,
          application: {
            select: {
              id: true,
              job: { select: { title: true, company: { select: { profile: { select: { company: true } }, username: true } } } },
              applicant: { select: { username: true, profile: { select: { headline: true } } } },
            },
          },
        },
      }),
      this.prisma.jobApplication.findMany({
        where: scope,
        orderBy: { updatedAt: 'desc' },
        take: 3,
        select: {
          id: true,
          status: true,
          updatedAt: true,
          job: { select: { title: true } },
          applicant: { select: { username: true } },
        },
      }),
      user.role === UserRole.COMPANY
        ? this.prisma.job.count({ where: { companyId: userId, status: 'OPEN' } })
        : Promise.resolve(0),
    ]);

    return {
      firstName,
      role: user.role,
      activeApplications,
      interviewsThisWeek,
      unreadMessages,
      draft: draftPayload,
      primaryAction,
      empty: user.role === UserRole.JOBSEEKER && activeApplications === 0 && !draftPayload,
      pipeline: Object.fromEntries(grouped.map((row) => [row.status, row._count])),
      upcoming,
      recent,
      openJobs,
      profileCompletion: profileCompletion(user.profile, user.role),
    };
  }

  async pipeline(
    userId: string,
    params: { jobId?: string; q?: string; status?: string; sort?: string; take?: string; skip?: string },
  ) {
    await this.assertRole(userId, UserRole.COMPANY);
    const status = this.parseStatus(params.status);
    if (status === ApplicationStatus.DRAFT) {
      throw new BadRequestException('Drafts are only visible to the candidate');
    }
    if (params.jobId) {
      const job = await this.prisma.job.findFirst({
        where: { id: params.jobId, companyId: userId },
        select: { id: true },
      });
      if (!job) throw new NotFoundException('Job not found');
    }
    const page = pageParams(params.take, params.skip);
    const q = params.q?.trim();
    const sort = params.sort === 'oldest' ? 'oldest' : 'newest';
    const where: Prisma.JobApplicationWhereInput = {
      job: { companyId: userId, ...(params.jobId ? { id: params.jobId } : {}) },
      status: status ?? { not: ApplicationStatus.DRAFT },
      ...(q
        ? {
            applicant: {
              OR: [
                { username: { contains: q, mode: 'insensitive' } },
                { profile: { is: { headline: { contains: q, mode: 'insensitive' } } } },
              ],
            },
          }
        : {}),
    };
    const [rows, total, grouped, jobs] = await Promise.all([
      this.prisma.jobApplication.findMany({
        where,
        orderBy: { createdAt: sort === 'oldest' ? 'asc' : 'desc' },
        ...page,
        select: {
          id: true,
          jobId: true,
          status: true,
          rating: true,
          createdAt: true,
          updatedAt: true,
          job: { select: { id: true, title: true } },
          applicant: {
            select: {
              id: true,
              username: true,
              profile: { select: { avatarUrl: true, headline: true } },
            },
          },
          documents: { where: { kind: 'CV' }, select: { id: true }, take: 1 },
        },
      }),
      this.prisma.jobApplication.count({ where }),
      this.prisma.jobApplication.groupBy({
        by: ['status'],
        where: {
          job: { companyId: userId, ...(params.jobId ? { id: params.jobId } : {}) },
          status: { not: ApplicationStatus.DRAFT },
        },
        _count: true,
      }),
      this.prisma.job.findMany({
        where: { companyId: userId },
        orderBy: { createdAt: 'desc' },
        select: { id: true, title: true, status: true },
      }),
    ]);
    return {
      applications: rows.map((row) => ({ ...row, hasCv: row.documents.length > 0 })),
      total,
      ...page,
      counts: Object.fromEntries(grouped.map((row) => [row.status, row._count])),
      jobs,
    };
  }

  async listMine(
    userId: string,
    params: { q?: string; status?: string; take?: string; skip?: string },
  ) {
    await this.assertRole(userId, UserRole.JOBSEEKER);
    const status = this.parseStatus(params.status);
    const page = pageParams(params.take, params.skip);
    const q = params.q?.trim();
    const where: Prisma.JobApplicationWhereInput = {
      applicantId: userId,
      ...(status ? { status } : {}),
      ...(q
        ? {
            AND: searchTokens(q).map((token) => ({
              job: {
                OR: [
                  { title: { contains: token, mode: 'insensitive' as const } },
                  { company: { username: { contains: token, mode: 'insensitive' as const } } },
                  { company: { profile: { is: { company: { contains: token, mode: 'insensitive' as const } } } } },
                ],
              },
            })),
          }
        : {}),
    };
    const [applications, total] = await Promise.all([
      this.prisma.jobApplication.findMany({
        where,
        include: APPLICATION_INCLUDE,
        orderBy: { updatedAt: 'desc' },
        ...page,
      }),
      this.prisma.jobApplication.count({ where }),
    ]);
    return {
      applications: applications.map((item) => this.present(item, 'candidate')),
      total,
      ...page,
    };
  }

  async listForJob(
    userId: string,
    jobId: string,
    params: { q?: string; status?: string; sort?: string; take?: string; skip?: string },
  ) {
    const job = await this.prisma.job.findUnique({
      where: { id: jobId },
      select: { companyId: true, title: true },
    });
    if (!job) throw new NotFoundException('Job not found');
    if (job.companyId !== userId) throw new ForbiddenException('You do not own this job offer');

    const status = this.parseStatus(params.status);
    if (status === ApplicationStatus.DRAFT) {
      throw new BadRequestException('Drafts are only visible to the candidate');
    }
    const page = pageParams(params.take, params.skip);
    const q = params.q?.trim();
    const sort = ['newest', 'oldest', 'rating'].includes(params.sort ?? '') ? params.sort : 'newest';
    const blocked = await this.blockedIds(userId);
    const where: Prisma.JobApplicationWhereInput = {
      jobId,
      status: status ? status : { not: ApplicationStatus.DRAFT },
      ...(blocked.length ? { applicantId: { notIn: blocked } } : {}),
      ...(q
        ? {
            applicant: {
              OR: [
                { username: { contains: q, mode: 'insensitive' } },
                { profile: { is: { headline: { contains: q, mode: 'insensitive' } } } },
              ],
            },
          }
        : {}),
    };
    const orderBy: Prisma.JobApplicationOrderByWithRelationInput[] =
      sort === 'oldest'
        ? [{ createdAt: 'asc' }]
        : sort === 'rating'
          ? [{ rating: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }]
          : [{ createdAt: 'desc' }];

    const [rows, total] = await Promise.all([
      this.prisma.jobApplication.findMany({
        where,
        orderBy,
        ...page,
        select: {
          id: true,
          status: true,
          rating: true,
          coverLetter: true,
          createdAt: true,
          updatedAt: true,
          applicant: {
            select: {
              id: true,
              username: true,
              profile: { select: { avatarUrl: true, headline: true, location: true } },
            },
          },
          documents: {
            where: { kind: 'CV' },
            take: 1,
            select: { id: true, name: true, mimeType: true },
          },
        },
      }),
      this.prisma.jobApplication.count({ where }),
    ]);
    return { applications: rows, total, ...page, job: { id: jobId, title: job.title } };
  }

  async saveDraft(userId: string, dto: SaveDraftDto) {
    await this.assertRole(userId, UserRole.JOBSEEKER);
    const job = await this.requireOpenJob(dto.jobId, userId);
    const existing = await this.prisma.jobApplication.findUnique({
      where: { jobId_applicantId: { jobId: dto.jobId, applicantId: userId } },
      include: APPLICATION_INCLUDE,
    });
    if (existing && existing.status !== ApplicationStatus.DRAFT && existing.status !== ApplicationStatus.WITHDRAWN) {
      throw new ConflictException('You already applied to this job');
    }

    let application: LoadedApplication;
    if (!existing) {
      const created = await this.prisma.jobApplication.create({
        data: {
          jobId: dto.jobId,
          applicantId: userId,
          status: ApplicationStatus.DRAFT,
          coverLetter: dto.coverLetter?.trim() || null,
          currentStep: dto.step ?? 0,
          history: { create: { toStatus: ApplicationStatus.DRAFT, actorId: userId } },
        },
        include: APPLICATION_INCLUDE,
      });
      application = created;
    } else {
      if (existing.status === ApplicationStatus.WITHDRAWN) {
        await this.transition(userId, existing.id, ApplicationStatus.DRAFT);
      }
      application = await this.prisma.jobApplication.update({
        where: { id: existing.id },
        data: {
          ...(dto.coverLetter !== undefined ? { coverLetter: dto.coverLetter.trim() || null } : {}),
          ...(dto.step !== undefined ? { currentStep: dto.step } : {}),
        },
        include: APPLICATION_INCLUDE,
      });
    }

    if (dto.documentId) {
      await this.documents.attach(userId, dto.documentId, application.id);
    }
    if (dto.answers?.length) {
      await this.saveAnswers(application.id, job.id, dto.answers);
    }
    return this.get(userId, application.id);
  }

  async submit(userId: string, applicationId: string) {
    const application = await this.load(userId, applicationId);
    if (application.applicantId !== userId) throw new ForbiddenException();
    if (application.status !== ApplicationStatus.DRAFT) {
      throw new BadRequestException('This application was already submitted');
    }
    if (application.job.status !== JobStatus.OPEN) {
      throw new BadRequestException('This job offer is not open');
    }
    const cv = application.documents.find((document) => document.kind === 'CV');
    if (!cv) throw new BadRequestException('Upload a CV before submitting');
    for (const question of application.job.screeningQuestions) {
      if (!question.required) continue;
      const answer = application.screeningAnswers.find((item) => item.questionId === question.id);
      if (!answer?.answer.trim()) {
        throw new BadRequestException(`Answer required: ${question.prompt}`);
      }
    }
    await this.transition(userId, applicationId, ApplicationStatus.PENDING);
    await this.ensureThread(applicationId, application.applicantId, application.job.companyId);
    return this.get(userId, applicationId);
  }

  /** One-step apply kept for the existing API. Drafts must be finished in the wizard. */
  async applyNow(userId: string, jobId: string, coverLetter?: string) {
    await this.assertRole(userId, UserRole.JOBSEEKER);
    await this.requireOpenJob(jobId, userId);
    const existing = await this.prisma.jobApplication.findUnique({
      where: { jobId_applicantId: { jobId, applicantId: userId } },
      select: { id: true, status: true },
    });
    if (existing?.status === ApplicationStatus.DRAFT) {
      throw new ConflictException('You have an unfinished application for this role');
    }
    if (existing && existing.status !== ApplicationStatus.WITHDRAWN) {
      throw new ConflictException('You already applied to this job');
    }

    let applicationId = existing?.id;
    if (!applicationId) {
      const created = await this.prisma.jobApplication.create({
        data: {
          jobId,
          applicantId: userId,
          status: ApplicationStatus.DRAFT,
          coverLetter: coverLetter?.trim() || null,
          history: { create: { toStatus: ApplicationStatus.DRAFT, actorId: userId } },
        },
        select: { id: true },
      });
      applicationId = created.id;
    } else if (coverLetter !== undefined) {
      await this.prisma.jobApplication.update({
        where: { id: applicationId },
        data: { coverLetter: coverLetter.trim() || null },
      });
    }
    if (existing?.status === ApplicationStatus.WITHDRAWN) {
      await this.transition(userId, applicationId, ApplicationStatus.DRAFT);
    }
    await this.transition(userId, applicationId, ApplicationStatus.PENDING);
    const loaded = await this.load(userId, applicationId);
    await this.ensureThread(applicationId, loaded.applicantId, loaded.job.companyId);
    return this.get(userId, applicationId);
  }

  async withdraw(userId: string, jobId: string) {
    const application = await this.prisma.jobApplication.findFirst({
      where: { jobId, applicantId: userId },
      select: { id: true, status: true },
    });
    if (!application) throw new NotFoundException('Application not found');
    if (application.status === ApplicationStatus.WITHDRAWN) {
      throw new BadRequestException('This application is already withdrawn');
    }
    if (application.status === ApplicationStatus.DRAFT) {
      await this.prisma.jobApplication.delete({ where: { id: application.id } });
      return { success: true };
    }
    await this.transition(userId, application.id, ApplicationStatus.WITHDRAWN);
    return { success: true };
  }

  async setStatus(userId: string, jobId: string, applicationId: string, status: ApplicationStatus) {
    const application = await this.load(userId, applicationId);
    if (application.jobId !== jobId || application.job.companyId !== userId) {
      throw new NotFoundException('Application not found');
    }
    await this.transition(userId, applicationId, status);
    return this.get(userId, applicationId);
  }

  async bulkStatus(userId: string, dto: BulkStatusDto) {
    const results: { id: string; ok: boolean; message?: string }[] = [];
    for (const id of dto.applicationIds) {
      try {
        const application = await this.load(userId, id);
        if (application.job.companyId !== userId) throw new ForbiddenException();
        await this.transition(userId, id, dto.status);
        results.push({ id, ok: true });
      } catch (error) {
        results.push({
          id,
          ok: false,
          message: error instanceof Error ? error.message : 'Could not update this application',
        });
      }
    }
    return { results };
  }

  async review(userId: string, applicationId: string, dto: ReviewApplicationDto) {
    const application = await this.load(userId, applicationId);
    if (application.job.companyId !== userId) throw new ForbiddenException();
    if (dto.rating != null) {
      await this.prisma.jobApplication.update({
        where: { id: applicationId },
        data: { rating: dto.rating },
      });
    }
    if (dto.note) {
      await this.prisma.applicationNote.create({
        data: { applicationId, authorId: userId, body: dto.note.trim() },
      });
    }
    return this.get(userId, applicationId);
  }

  async get(userId: string, applicationId: string) {
    const application = await this.load(userId, applicationId);
    const role = application.applicantId === userId ? 'candidate' : 'company';
    const presented = this.present(application, role);
    if (application.conversation?.id) {
      const messages = await this.prisma.message.findMany({
        where: { conversationId: application.conversation.id, deletedAt: null },
        orderBy: { createdAt: 'asc' },
        take: 50,
        select: {
          id: true,
          content: true,
          createdAt: true,
          senderId: true,
          sender: { select: { username: true } },
          attachments: { select: { id: true, url: true, name: true, mimeType: true, size: true } },
        },
      });
      return { ...presented, messages };
    }
    return { ...presented, messages: [] };
  }

  async messages(userId: string, applicationId: string, take?: string, skip?: string) {
    const application = await this.load(userId, applicationId);
    const page = pageParams(take, skip);
    if (!application.conversation?.id) return { messages: [], total: 0, ...page };
    const where = { conversationId: application.conversation.id, deletedAt: null };
    const [messages, total] = await Promise.all([
      this.prisma.message.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        ...page,
        include: {
          sender: { select: { id: true, username: true } },
          attachments: true,
        },
      }),
      this.prisma.message.count({ where }),
    ]);
    return { messages, total, ...page, conversationId: application.conversation.id };
  }

  async postMessage(userId: string, applicationId: string, dto: ApplicationMessageDto) {
    const application = await this.load(userId, applicationId);
    if (
      application.status === ApplicationStatus.DRAFT ||
      application.status === ApplicationStatus.WITHDRAWN
    ) {
      throw new BadRequestException('Messaging opens after the application is submitted');
    }
    const conversationId = await this.ensureThread(
      application.id,
      application.applicantId,
      application.job.companyId,
    );
    let attachment: Prisma.MessageAttachmentCreateWithoutMessageInput | undefined;
    if (dto.documentId) {
      const document = await this.documents.attach(userId, dto.documentId, application.id);
      attachment = {
        type: document.mimeType.startsWith('image/') ? AttachmentType.IMAGE : AttachmentType.DOCUMENT,
        url: `/api/documents/${document.id}/file`,
        name: document.name,
        mimeType: document.mimeType,
        size: document.size,
      };
    }
    const message = await this.prisma.message.create({
      data: {
        conversationId,
        senderId: userId,
        content: dto.content.trim(),
        ...(attachment ? { attachments: { create: attachment } } : {}),
      },
      include: {
        sender: { select: { id: true, username: true } },
        attachments: true,
      },
    });
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });

    const recipientId =
      userId === application.applicantId ? application.job.companyId : application.applicantId;
    const recipientEmail =
      userId === application.applicantId
        ? application.job.company.email
        : application.applicant.email;
    const text = `sent a message about ${application.job.title}: ${dto.content.trim().slice(0, 140)}`;
    await this.dispatch(recipientId, recipientEmail, {
      type: 'JOB_APPLICATION_UPDATE',
      actorId: userId,
      entityId: application.id,
      message: text,
      subject: `New message about ${application.job.title}`,
      applicationId: application.id,
      status: application.status,
    });
    this.emitUpdated(
      [application.applicantId, application.job.companyId],
      application.id,
      application.status,
    );
    return message;
  }

  /**
   * Single write path for status changes: checks the allowed transition,
   * stores history, then notifies the other party in the app and by email.
   */
  async transition(actorId: string, applicationId: string, to: ApplicationStatus, note?: string) {
    const application = await this.load(actorId, applicationId);
    if (application.status === to) return application;
    const actor = application.applicantId === actorId ? 'candidate' : 'company';
    if (actor === 'company' && application.job.companyId !== actorId) {
      throw new ForbiddenException('You do not own this job offer');
    }
    if (actor === 'candidate' && application.applicantId !== actorId) {
      throw new ForbiddenException();
    }
    assertTransition(actor, application.status, to);

    await this.prisma.$transaction([
      this.prisma.jobApplication.update({
        where: { id: applicationId },
        data: { status: to },
      }),
      this.prisma.applicationStatusHistory.create({
        data: {
          applicationId,
          fromStatus: application.status,
          toStatus: to,
          actorId,
          note: note?.slice(0, 500),
        },
      }),
    ]);

    if (to !== ApplicationStatus.DRAFT) {
      const toCompany = to === ApplicationStatus.PENDING || to === ApplicationStatus.WITHDRAWN;
      const recipientId = toCompany ? application.job.companyId : application.applicantId;
      const recipientEmail = toCompany ? application.job.company.email : application.applicant.email;
      await this.dispatch(recipientId, recipientEmail, {
        type: notificationType(to),
        actorId,
        entityId: application.id,
        message: statusMessage(to, application.job.title, note),
        subject: `Update on ${application.job.title}`,
        applicationId,
        status: to,
      });
    }
    this.emitUpdated([application.applicantId, application.job.companyId], applicationId, to);
    return this.load(actorId, applicationId);
  }

  async sendOffer(userId: string, jobId: string, applicationId: string, message: string) {
    const application = await this.load(userId, applicationId);
    if (application.jobId !== jobId || application.job.companyId !== userId) {
      throw new NotFoundException('Application not found');
    }
    if (
      application.status === ApplicationStatus.DRAFT ||
      application.status === ApplicationStatus.REJECTED ||
      application.status === ApplicationStatus.WITHDRAWN
    ) {
      throw new BadRequestException('Cannot send an offer to this applicant');
    }
    if (COMPANY_TRANSITIONS[application.status].includes(ApplicationStatus.ACCEPTED)) {
      await this.transition(userId, applicationId, ApplicationStatus.ACCEPTED, message.trim());
    } else {
      await this.notifyCurrent(userId, applicationId, message.trim());
    }
    return { success: true };
  }

  /** Notification for a repeated interview or offer that does not change status. */
  async notifyCurrent(actorId: string, applicationId: string, note: string) {
    const application = await this.load(actorId, applicationId);
    if (application.job.companyId !== actorId) throw new ForbiddenException();
    await this.dispatch(application.applicantId, application.applicant.email, {
      type:
        application.status === ApplicationStatus.ACCEPTED
          ? 'JOB_OFFER'
          : 'INTERVIEW_INVITATION',
      actorId,
      entityId: application.id,
      message: statusMessage(application.status, application.job.title, note),
      subject: `Update on ${application.job.title}`,
      applicationId,
      status: application.status,
    });
    this.emitUpdated([application.applicantId, application.job.companyId], applicationId, application.status);
  }

  private async dispatch(
    recipientId: string,
    recipientEmail: string,
    input: {
      type: NotificationType;
      actorId: string;
      entityId: string;
      message: string;
      subject: string;
      applicationId: string;
      status: ApplicationStatus;
    },
  ) {
    await this.notifications.create(recipientId, {
      type: input.type,
      actorId: input.actorId,
      entityId: input.entityId,
      message: input.message,
      dedupe: false,
    });
    const link = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/applications/${input.applicationId}`;
    this.mailQueue.enqueue({
      to: recipientEmail,
      subject: input.subject,
      text: `${input.message}\n\n${link}`,
      html: `<p>${escapeHtml(input.message)}</p><p><a href="${link}">Open the application</a></p>`,
    });
  }

  private emitUpdated(userIds: string[], applicationId: string, status: ApplicationStatus) {
    for (const userId of userIds) {
      notificationEvents.emit(APPLICATION_UPDATED, { userId, applicationId, status });
    }
  }

  private present(application: LoadedApplication, role: 'candidate' | 'company') {
    const timeline = [
      ...application.history.map((item) => ({
        id: item.id,
        at: item.createdAt,
        kind: 'status' as const,
        label: statusLabel(item.toStatus),
        detail: item.note,
      })),
      ...application.interviews.map((item) => ({
        id: item.id,
        at: item.createdAt,
        kind: 'interview' as const,
        label: 'Interview scheduled',
        detail: `${item.scheduledAt.toISOString()} · ${item.message}`,
      })),
      ...(role === 'company'
        ? application.notes.map((item) => ({
            id: item.id,
            at: item.createdAt,
            kind: 'note' as const,
            label: 'Private note',
            detail: item.body,
          }))
        : []),
    ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

    return {
      id: application.id,
      status: application.status,
      coverLetter: application.coverLetter,
      currentStep: application.currentStep,
      rating: role === 'company' ? application.rating : null,
      createdAt: application.createdAt,
      updatedAt: application.updatedAt,
      job: {
        ...application.job,
        company: application.job.company
          ? { ...application.job.company, email: undefined }
          : application.job.company,
      },
      applicant:
        role === 'company' && application.applicant
          ? { ...application.applicant, email: undefined }
          : undefined,
      documents: application.documents,
      screeningAnswers: application.screeningAnswers,
      interviews: application.interviews,
      history: application.history,
      notes: role === 'company' ? application.notes : [],
      conversationId: application.conversation?.id ?? null,
      timeline,
    };
  }

  private async load(userId: string, applicationId: string) {
    const application = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
      include: APPLICATION_INCLUDE,
    });
    if (!application) throw new NotFoundException('Application not found');
    const isCandidate = application.applicantId === userId;
    const isCompany = application.job.companyId === userId;
    if (!isCandidate && !isCompany) throw new ForbiddenException('You cannot view this application');
    if (application.status === ApplicationStatus.DRAFT && !isCandidate) {
      throw new NotFoundException('Application not found');
    }
    if (await this.isBlocked(userId, isCandidate ? application.job.companyId : application.applicantId)) {
      throw new ForbiddenException('You cannot view this application');
    }
    return application;
  }

  private async requireOpenJob(jobId: string, userId: string) {
    const job = await this.prisma.job.findUnique({
      where: { id: jobId },
      select: { id: true, companyId: true, status: true, title: true },
    });
    if (!job || job.status !== JobStatus.OPEN) throw new NotFoundException('This job offer is not open');
    if (job.companyId === userId) throw new BadRequestException('You cannot apply to your own job offer');
    if (await this.isBlocked(userId, job.companyId)) {
      throw new ForbiddenException('You cannot apply to this job offer');
    }
    return job;
  }

  private async saveAnswers(
    applicationId: string,
    jobId: string,
    answers: { questionId: string; answer: string }[],
  ) {
    const questions = await this.prisma.screeningQuestion.findMany({
      where: { jobId },
      select: { id: true },
    });
    const allowed = new Set(questions.map((question) => question.id));
    for (const answer of answers) {
      if (!allowed.has(answer.questionId)) {
        throw new BadRequestException('That screening question does not belong to this job');
      }
      await this.prisma.screeningAnswer.upsert({
        where: {
          applicationId_questionId: { applicationId, questionId: answer.questionId },
        },
        create: { applicationId, questionId: answer.questionId, answer: answer.answer.trim() },
        update: { answer: answer.answer.trim() },
      });
    }
  }

  private async ensureThread(applicationId: string, candidateId: string, companyId: string) {
    const existing = await this.prisma.conversation.findUnique({
      where: { applicationId },
      select: { id: true },
    });
    if (existing) return existing.id;
    const created = await this.prisma.conversation.create({
      data: {
        applicationId,
        participants: { create: [{ userId: candidateId }, { userId: companyId }] },
      },
      select: { id: true },
    });
    return created.id;
  }

  private parseStatus(status?: string): ApplicationStatus | undefined {
    if (!status) return undefined;
    if (!Object.values(ApplicationStatus).includes(status as ApplicationStatus)) {
      throw new BadRequestException('Invalid application status');
    }
    return status as ApplicationStatus;
  }

  private async assertRole(userId: string, role: UserRole) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (user?.role !== role) throw new ForbiddenException('You do not have access to this action');
  }

  private async isBlocked(userId: string, otherId: string) {
    const block = await this.prisma.block.findFirst({
      where: {
        OR: [
          { blockerId: userId, blockedId: otherId },
          { blockerId: otherId, blockedId: userId },
        ],
      },
      select: { id: true },
    });
    return Boolean(block);
  }

  private async blockedIds(userId: string) {
    const blocks = await this.prisma.block.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    return blocks.map((block) => (block.blockerId === userId ? block.blockedId : block.blockerId));
  }
}

function weekRange(now = new Date()) {
  const day = now.getUTCDay();
  const diffToMonday = (day + 6) % 7;
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - diffToMonday));
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 7);
  return { start, end };
}

function displayFirstName(user: {
  username: string;
  role: UserRole;
  profile: { fullName: string | null; headline: string | null; company: string | null } | null;
}) {
  const company = user.profile?.company?.trim();
  if (user.role === UserRole.COMPANY && company) return company.split(/\s+/)[0];
  return firstNameFrom(user.profile?.fullName?.trim(), user.username);
}

function firstNameFrom(value: string | undefined, username: string) {
  if (!value) return '';
  const handle = username.toLowerCase();
  const packed = value.toLowerCase().replace(/\s+/g, '');
  const singleWord = !/\s/.test(value);
  if (packed === handle || (singleWord && handle.startsWith(packed))) return '';
  return value.split(/\s+/)[0];
}

function notificationType(status: ApplicationStatus): NotificationType {
  if (status === ApplicationStatus.PENDING) return 'JOB_APPLICATION';
  if (status === ApplicationStatus.ACCEPTED || status === ApplicationStatus.HIRED) return 'JOB_OFFER';
  if (status === ApplicationStatus.REJECTED) return 'JOB_APPLICATION_REJECTED';
  if (status === ApplicationStatus.INTERVIEW) return 'INTERVIEW_INVITATION';
  return 'JOB_APPLICATION_UPDATE';
}

function statusMessage(status: ApplicationStatus, title: string, note?: string) {
  const extra = note ? `: ${note}` : '';
  switch (status) {
    case ApplicationStatus.PENDING:
      return `applied to ${title}`;
    case ApplicationStatus.REVIEWED:
      return `moved your application for ${title} under review`;
    case ApplicationStatus.SHORTLISTED:
      return `shortlisted your application for ${title}`;
    case ApplicationStatus.INTERVIEW:
      return `scheduled an interview for ${title}${extra}`;
    case ApplicationStatus.INTERVIEW_COMPLETED:
      return `marked the interview complete for ${title}`;
    case ApplicationStatus.ACCEPTED:
      return `sent you an offer for ${title}${extra}`;
    case ApplicationStatus.HIRED:
      return `hired you for ${title}`;
    case ApplicationStatus.REJECTED:
      return `rejected your application for ${title}`;
    case ApplicationStatus.WITHDRAWN:
      return `withdrew their application for ${title}`;
    default:
      return `updated an application for ${title}`;
  }
}

export function statusLabel(status: ApplicationStatus) {
  switch (status) {
    case ApplicationStatus.DRAFT:
      return 'Draft';
    case ApplicationStatus.PENDING:
      return 'Submitted';
    case ApplicationStatus.REVIEWED:
      return 'Under Review';
    case ApplicationStatus.SHORTLISTED:
      return 'Shortlisted';
    case ApplicationStatus.INTERVIEW:
      return 'Interview Scheduled';
    case ApplicationStatus.INTERVIEW_COMPLETED:
      return 'Interview Completed';
    case ApplicationStatus.ACCEPTED:
      return 'Offer Received';
    case ApplicationStatus.HIRED:
      return 'Hired';
    case ApplicationStatus.REJECTED:
      return 'Rejected';
    case ApplicationStatus.WITHDRAWN:
      return 'Withdrawn';
    default:
      return status;
  }
}

function profileCompletion(
  profile: {
    headline: string | null;
    company: string | null;
    bio: string | null;
    location: string | null;
    website: string | null;
    industry: string | null;
    companySize: string | null;
    foundedYear: string | null;
    avatarUrl: string | null;
    culture: string | null;
    benefits: string | null;
    skills: { id: string }[];
  } | null,
  role: UserRole,
) {
  if (!profile) return 0;
  const values =
    role === UserRole.COMPANY
      ? [
          profile.company,
          profile.headline,
          profile.bio,
          profile.location,
          profile.website,
          profile.industry,
          profile.companySize,
          profile.foundedYear,
          profile.avatarUrl,
          profile.culture,
          profile.benefits,
        ]
      : [profile.headline, profile.bio, profile.location, profile.avatarUrl, profile.skills.length ? 'skills' : ''];
  const filled = values.filter((value) => Boolean(value && String(value).trim())).length;
  return Math.round((filled / values.length) * 100);
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
