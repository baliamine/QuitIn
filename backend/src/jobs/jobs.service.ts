import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ApplicationStatus, JobStatus, JobType, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { MailQueueService } from '../mail/mail-queue.service';
import { pageParams } from '../common/pagination';
import { searchTokens } from '../common/search-text';
import { CreateJobDto, UpdateJobDto } from './dto/job.dto';

const COMPANY_SELECT = {
  id: true,
  username: true,
  profile: {
    select: {
      avatarUrl: true,
      headline: true,
      company: true,
      location: true,
      industry: true,
      companySize: true,
    },
  },
} satisfies Prisma.UserSelect;

const jobSelect = (currentUserId: string) =>
  ({
    id: true,
    title: true,
    description: true,
    location: true,
    type: true,
    salaryMin: true,
    salaryMax: true,
    status: true,
    createdAt: true,
    updatedAt: true,
    company: { select: COMPANY_SELECT },
    _count: {
      select: {
        applications: {
          where: { status: { notIn: [ApplicationStatus.DRAFT, ApplicationStatus.WITHDRAWN] } },
        },
      },
    },
    screeningQuestions: {
      orderBy: { position: 'asc' },
      select: { id: true, prompt: true, required: true, position: true },
    },
    applications: {
      where: { applicantId: currentUserId },
      select: { id: true, status: true, currentStep: true },
      take: 1,
    },
  }) satisfies Prisma.JobSelect;

@Injectable()
export class JobsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly mailQueue: MailQueueService,
  ) {}

  private async assertRole(userId: string, role: UserRole) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (user?.role !== role) {
      throw new ForbiddenException(
        role === UserRole.COMPANY
          ? 'Only company accounts can manage job offers'
          : 'Only job seeker accounts can apply to jobs',
      );
    }
  }

  private async assertOwner(userId: string, jobId: string) {
    const job = await this.prisma.job.findUnique({
      where: { id: jobId },
      select: { companyId: true },
    });
    if (!job) throw new NotFoundException('Job not found');
    if (job.companyId !== userId) {
      throw new ForbiddenException('You do not own this job offer');
    }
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
    return blocks.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId));
  }

  private validateSalary(salaryMin?: number | null, salaryMax?: number | null) {
    if (salaryMin != null && salaryMax != null && salaryMax < salaryMin) {
      throw new BadRequestException('Maximum salary cannot be lower than minimum salary');
    }
  }

  async list(
    userId: string,
    params: {
      q?: string;
      location?: string;
      type?: string;
      company?: string;
      sort?: string;
      take?: number | string;
      skip?: number | string;
    },
  ) {
    const q = params.q?.trim();
    const location = params.location?.trim();
    const company = params.company?.trim().toLowerCase();
    const type = this.parseJobType(params.type);
    const page = pageParams(params.take, params.skip);
    const sort = ['newest', 'oldest', 'salary', 'applicants'].includes(params.sort ?? '')
      ? (params.sort as 'newest' | 'oldest' | 'salary' | 'applicants')
      : 'newest';
    const orderBy: Prisma.JobOrderByWithRelationInput[] =
      sort === 'oldest'
        ? [{ createdAt: 'asc' }]
        : sort === 'salary'
          ? [
              { salaryMax: { sort: 'desc', nulls: 'last' } },
              { salaryMin: { sort: 'desc', nulls: 'last' } },
              { createdAt: 'desc' },
            ]
          : sort === 'applicants'
            ? [{ applications: { _count: 'desc' } }, { createdAt: 'desc' }]
            : [{ createdAt: 'desc' }];
    const blocked = await this.blockedIds(userId);

    const where: Prisma.JobWhereInput = {
      status: JobStatus.OPEN,
      ...(blocked.length ? { companyId: { notIn: blocked } } : {}),
      ...(q
        ? {
            AND: searchTokens(q).map((token) => ({
              OR: [
                { title: { contains: token, mode: 'insensitive' as const } },
                { description: { contains: token, mode: 'insensitive' as const } },
                { location: { contains: token, mode: 'insensitive' as const } },
                { company: { username: { contains: token, mode: 'insensitive' as const } } },
                { company: { profile: { is: { company: { contains: token, mode: 'insensitive' as const } } } } },
              ],
            })),
          }
        : {}),
      ...(location ? { location: { contains: location, mode: 'insensitive' } } : {}),
      ...(type ? { type } : {}),
      ...(company ? { company: { username: company } } : {}),
    };

    const [jobs, total] = await Promise.all([
      this.prisma.job.findMany({
        where,
        select: jobSelect(userId),
        orderBy,
        ...page,
      }),
      this.prisma.job.count({ where }),
    ]);
    return { jobs, total, ...page };
  }

  private parseJobType(type?: string): JobType | undefined {
    if (!type) return undefined;
    if (!Object.values(JobType).includes(type as JobType)) {
      throw new BadRequestException('Invalid job type');
    }
    return type as JobType;
  }

  async get(userId: string, jobId: string) {
    const job = await this.prisma.job.findUnique({
      where: { id: jobId },
      select: jobSelect(userId),
    });
    if (!job) throw new NotFoundException('Job not found');
    if (await this.isBlocked(userId, job.company.id)) {
      throw new ForbiddenException('You cannot view this job offer');
    }
    if (job.status !== 'OPEN' && job.company.id !== userId) {
      const applied = await this.prisma.jobApplication.findFirst({
        where: { jobId, applicantId: userId },
        select: { id: true },
      });
      if (!applied) throw new NotFoundException('Job not found');
    }
    return job;
  }

  async listMine(userId: string, take?: string, skip?: string) {
    await this.assertRole(userId, UserRole.COMPANY);
    const page = pageParams(take, skip, 50);
    const where = { companyId: userId };
    const [jobs, total] = await Promise.all([
      this.prisma.job.findMany({
        where,
        select: jobSelect(userId),
        orderBy: { createdAt: 'desc' },
        ...page,
      }),
      this.prisma.job.count({ where }),
    ]);
    return { jobs, total, ...page };
  }

  async create(userId: string, dto: CreateJobDto) {
    await this.assertRole(userId, UserRole.COMPANY);
    this.validateSalary(dto.salaryMin, dto.salaryMax);
    const job = await this.prisma.job.create({
      data: {
        companyId: userId,
        title: dto.title.trim(),
        description: dto.description.trim(),
        location: dto.location.trim(),
        type: dto.type,
        salaryMin: dto.salaryMin,
        salaryMax: dto.salaryMax,
        ...(dto.questions?.length
          ? {
              screeningQuestions: {
                create: dto.questions.map((question, index) => ({
                  prompt: question.prompt.trim(),
                  required: question.required !== false,
                  position: index,
                })),
              },
            }
          : {}),
      },
    });
    return this.get(userId, job.id);
  }

  async update(userId: string, jobId: string, dto: UpdateJobDto) {
    await this.assertOwner(userId, jobId);
    const current = await this.prisma.job.findUnique({
      where: { id: jobId },
      select: { salaryMin: true, salaryMax: true },
    });
    const salaryMin = dto.salaryMin === undefined ? current?.salaryMin : dto.salaryMin;
    const salaryMax = dto.salaryMax === undefined ? current?.salaryMax : dto.salaryMax;
    this.validateSalary(salaryMin, salaryMax);

    await this.prisma.job.update({
      where: { id: jobId },
      data: {
        title: dto.title?.trim(),
        description: dto.description?.trim(),
        location: dto.location?.trim(),
        type: dto.type,
        salaryMin,
        salaryMax,
        status: dto.status,
      },
    });
    return this.get(userId, jobId);
  }

  async remove(userId: string, jobId: string) {
    await this.assertOwner(userId, jobId);
    const job = await this.prisma.job.findUnique({
      where: { id: jobId },
      select: { title: true },
    });
    const applicants = await this.prisma.jobApplication.findMany({
      where: {
        jobId,
        status: { notIn: [ApplicationStatus.DRAFT, ApplicationStatus.WITHDRAWN] },
      },
      select: { applicantId: true, applicant: { select: { email: true } } },
    });
    await this.notifications.removeJobNotifications(jobId);
    await this.prisma.job.delete({ where: { id: jobId } });
    await Promise.all(
      applicants.map((applicant) =>
        this.notifications.create(applicant.applicantId, {
          type: 'JOB_APPLICATION_UPDATE',
          actorId: userId,
          message: `removed the role ${job?.title ?? 'a job'}. Your application is closed.`,
        }),
      ),
    );
    const link = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/jobs`;
    for (const applicant of applicants) {
      this.mailQueue.enqueue({
        to: applicant.applicant.email,
        subject: `Role closed: ${job?.title ?? 'a job'}`,
        text: `The role ${job?.title ?? ''} was removed. Your application is closed.\n\n${link}`,
        html: `<p>The role <strong>${escapeHtml(job?.title ?? 'a job')}</strong> was removed. Your application is closed.</p>`,
      });
    }
    return { success: true };
  }
}

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
