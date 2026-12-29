import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ApplicationStatus, InterviewFormat, InterviewResponse, InterviewStatus, UserRole } from '@prisma/client';
import { ApplicationsService } from '../applications/applications.service';
import { COMPANY_TRANSITIONS } from '../applications/transitions';
import { CalendarService } from '../calendar/calendar.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { ScheduleInterviewDto } from '../applications/dto/application.dto';

const INTERVIEW_INCLUDE = {
  application: {
    select: {
      id: true,
      status: true,
      applicantId: true,
      applicant: { select: { email: true, username: true, profile: { select: { headline: true } } } },
      job: {
        select: {
          id: true,
          title: true,
          companyId: true,
          company: {
            select: { email: true, username: true, profile: { select: { company: true, headline: true } } },
          },
        },
      },
    },
  },
  createdBy: { select: { id: true, username: true, email: true, profile: { select: { headline: true } } } },
} as const;

@Injectable()
export class InterviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly applications: ApplicationsService,
    private readonly calendar: CalendarService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (!user) throw new NotFoundException('User not found');
    const where =
      user.role === UserRole.COMPANY
        ? { application: { job: { companyId: userId } } }
        : { application: { applicantId: userId } };
    const interviews = await this.prisma.interview.findMany({
      where,
      include: INTERVIEW_INCLUDE,
      orderBy: { scheduledAt: 'asc' },
      take: 100,
    });
    const now = Date.now();
    const safe = interviews.map((item) => this.present(item));
    return {
      upcoming: safe.filter((item) => item.status === InterviewStatus.SCHEDULED && item.scheduledAt.getTime() >= now),
      past: safe.filter(
        (item) => item.status === InterviewStatus.COMPLETED || (item.status === InterviewStatus.SCHEDULED && item.scheduledAt.getTime() < now),
      ),
      cancelled: safe.filter((item) => item.status === InterviewStatus.CANCELLED),
    };
  }

  private present<T extends {
    createdBy: { email?: string };
    application: {
      applicant: { email?: string };
      job: { company: { email?: string } };
    };
  }>(interview: T) {
    return {
      ...interview,
      createdBy: { ...interview.createdBy, email: undefined },
      application: {
        ...interview.application,
        applicant: { ...interview.application.applicant, email: undefined },
        job: {
          ...interview.application.job,
          company: { ...interview.application.job.company, email: undefined },
        },
      },
    };
  }

  async schedule(userId: string, dto: ScheduleInterviewDto, jobId?: string) {
    const start = new Date(dto.scheduledAt);
    if (Number.isNaN(start.getTime()) || start.getTime() < Date.now() - 60_000) {
      throw new BadRequestException('Choose a current or future date');
    }
    const duration = dto.durationMins ?? 30;
    const end = dto.endsAt ? new Date(dto.endsAt) : new Date(start.getTime() + duration * 60_000);
    if (Number.isNaN(end.getTime()) || end.getTime() <= start.getTime()) {
      throw new BadRequestException('The end time must be after the start time');
    }
    const application = await this.prisma.jobApplication.findUnique({
      where: { id: dto.applicationId },
      select: {
        id: true,
        status: true,
        applicantId: true,
        jobId: true,
        job: { select: { companyId: true, title: true } },
        applicant: { select: { email: true } },
      },
    });
    if (!application || application.job.companyId !== userId || (jobId && application.jobId !== jobId)) {
      throw new NotFoundException('Application not found');
    }
    if (
      application.status === ApplicationStatus.DRAFT ||
      application.status === ApplicationStatus.REJECTED ||
      application.status === ApplicationStatus.WITHDRAWN ||
      application.status === ApplicationStatus.HIRED
    ) {
      throw new BadRequestException('Cannot schedule an interview for this application');
    }
    await this.assertNoConflict(userId, application.applicantId, start, end);

    const format = dto.format ?? InterviewFormat.ONLINE;
    const interview = await this.prisma.interview.create({
      data: {
        applicationId: application.id,
        createdById: userId,
        scheduledAt: start,
        endsAt: end,
        durationMins: duration,
        timezone: dto.timezone?.trim() || 'UTC',
        format,
        location: dto.location?.trim() || null,
        meetingUrl: dto.meetingUrl?.trim() || null,
        instructions: dto.instructions?.trim() || null,
        message: dto.message.trim(),
      },
      include: INTERVIEW_INCLUDE,
    });

    const calendar = await this.pushCalendar(userId, interview.id);
    const note = `${start.toISOString()} – ${end.toISOString()} (${interview.timezone}) — ${dto.message.trim()}`;
    if (COMPANY_TRANSITIONS[application.status].includes(ApplicationStatus.INTERVIEW)) {
      await this.applications.transition(userId, application.id, ApplicationStatus.INTERVIEW, note);
    } else {
      await this.applications.notifyCurrent(userId, application.id, note);
    }
    return { interview: this.present(await this.byId(interview.id)), calendar };
  }

  async respond(userId: string, interviewId: string, response: InterviewResponse) {
    if (response !== InterviewResponse.ACCEPTED && response !== InterviewResponse.DECLINED) {
      throw new BadRequestException('Accept or decline the invitation');
    }
    const interview = await this.owned(interviewId);
    if (interview.application.applicantId !== userId) {
      throw new ForbiddenException('Only the candidate can respond to this invitation');
    }
    if (interview.status !== InterviewStatus.SCHEDULED) {
      throw new BadRequestException('This interview is no longer scheduled');
    }
    const updated = await this.prisma.interview.update({
      where: { id: interviewId },
      data: { response },
      include: INTERVIEW_INCLUDE,
    });
    await this.notifications.create(interview.application.job.companyId, {
      type: 'INTERVIEW_RESPONSE',
      actorId: userId,
      entityId: interview.application.id,
      message:
        response === InterviewResponse.ACCEPTED
          ? `accepted the interview for ${interview.application.job.title}`
          : `declined the interview for ${interview.application.job.title}`,
    });
    return this.present(updated);
  }

  async cancel(userId: string, interviewId: string) {
    const interview = await this.owned(interviewId);
    if (interview.application.job.companyId !== userId) {
      throw new ForbiddenException('Only the company can cancel this interview');
    }
    if (interview.status === InterviewStatus.CANCELLED) return this.present(interview);
    const updated = await this.prisma.interview.update({
      where: { id: interviewId },
      data: { status: InterviewStatus.CANCELLED },
      include: INTERVIEW_INCLUDE,
    });
    await this.calendar.cancel(userId, interview.calendarEventId);
    await this.notifications.create(interview.application.applicantId, {
      type: 'INTERVIEW_CANCELLED',
      actorId: userId,
      entityId: interview.application.id,
      message: `cancelled the interview for ${interview.application.job.title}`,
    });
    return this.present(updated);
  }

  async reschedule(userId: string, interviewId: string, dto: ScheduleInterviewDto) {
    const interview = await this.owned(interviewId);
    if (interview.application.job.companyId !== userId) {
      throw new ForbiddenException('Only the company can reschedule this interview');
    }
    if (interview.status !== InterviewStatus.SCHEDULED) {
      throw new BadRequestException('This interview is no longer scheduled');
    }
    const start = new Date(dto.scheduledAt);
    const duration = dto.durationMins ?? interview.durationMins;
    const end = dto.endsAt ? new Date(dto.endsAt) : new Date(start.getTime() + duration * 60_000);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      throw new BadRequestException('Choose a valid start and end time');
    }
    await this.assertNoConflict(userId, interview.application.applicantId, start, end, interviewId);
    const updated = await this.prisma.interview.update({
      where: { id: interviewId },
      data: {
        scheduledAt: start,
        endsAt: end,
        durationMins: duration,
        timezone: dto.timezone?.trim() || interview.timezone,
        format: dto.format ?? interview.format,
        location: dto.location?.trim() || null,
        meetingUrl: dto.meetingUrl?.trim() || null,
        instructions: dto.instructions?.trim() || interview.instructions,
        message: dto.message.trim(),
        response: InterviewResponse.PENDING,
      },
    });
    const calendar = await this.pushCalendar(userId, updated.id);
    await this.notifications.create(interview.application.applicantId, {
      type: 'INTERVIEW_UPDATED',
      actorId: userId,
      entityId: interview.application.id,
      message: `rescheduled the interview for ${interview.application.job.title}`,
    });
    return { interview: this.present(await this.byId(updated.id)), calendar };
  }

  async retryCalendar(userId: string, interviewId: string) {
    const interview = await this.owned(interviewId);
    if (interview.application.job.companyId !== userId) throw new ForbiddenException();
    if (interview.status !== InterviewStatus.SCHEDULED) {
      throw new BadRequestException('This interview is no longer scheduled');
    }
    const calendar = await this.pushCalendar(userId, interviewId);
    return { interview: this.present(await this.byId(interviewId)), calendar };
  }

  async ics(userId: string, interviewId: string) {
    const interview = await this.owned(interviewId);
    const allowed =
      interview.createdById === userId ||
      interview.application.applicantId === userId ||
      interview.application.job.companyId === userId;
    if (!allowed) throw new ForbiddenException();
    const start = interview.scheduledAt;
    const end = interview.endsAt ?? new Date(start.getTime() + interview.durationMins * 60_000);
    const company = interview.application.job.company.profile?.company || interview.application.job.company.username;
    const summary = `Interview: ${interview.application.job.title} at ${company}`;
    const description = [
      interview.message,
      interview.instructions,
      interview.meetingUrl,
      interview.location,
    ]
      .filter(Boolean)
      .join('\\n');
    const body = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//QUITIN//Interviews//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:interview-${interview.id}@quitin`,
      `DTSTAMP:${stamp(new Date())}`,
      `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(end)}`,
      `SUMMARY:${escapeIcs(summary)}`,
      `DESCRIPTION:${escapeIcs(description)}`,
      interview.location ? `LOCATION:${escapeIcs(interview.location)}` : '',
      interview.meetingUrl ? `URL:${escapeIcs(interview.meetingUrl)}` : '',
      'END:VEVENT',
      'END:VCALENDAR',
    ]
      .filter(Boolean)
      .join('\r\n');
    return { filename: `interview-${interview.id}.ics`, body };
  }

  private async pushCalendar(userId: string, interviewId: string) {
    const interview = await this.byId(interviewId);
    const company =
      interview.application.job.company.profile?.company || interview.application.job.company.username;
    const result = await this.calendar.sync(userId, {
      interviewId: interview.id,
      summary: `Interview: ${interview.application.job.title} · ${company}`,
      description: [interview.message, interview.instructions].filter(Boolean).join('\n\n'),
      location: interview.location,
      meetingUrl: interview.meetingUrl,
      start: interview.scheduledAt,
      end: interview.endsAt ?? new Date(interview.scheduledAt.getTime() + interview.durationMins * 60_000),
      timezone: interview.timezone,
      attendees: [interview.createdBy.email, interview.application.applicant.email],
      online: interview.format === InterviewFormat.ONLINE && !interview.meetingUrl,
      existingEventId: interview.calendarEventId,
    });
    if (result.created && result.eventId) {
      await this.prisma.interview.update({
        where: { id: interviewId },
        data: { calendarEventId: result.eventId, calendarProvider: 'google' },
      });
    }
    return result;
  }

  private async assertNoConflict(
    companyId: string,
    applicantId: string,
    start: Date,
    end: Date,
    ignoreId?: string,
  ) {
    const nearby = await this.prisma.interview.findMany({
      where: {
        status: InterviewStatus.SCHEDULED,
        ...(ignoreId ? { id: { not: ignoreId } } : {}),
        scheduledAt: { lt: end },
        OR: [{ createdById: companyId }, { application: { applicantId } }],
      },
      select: { scheduledAt: true, endsAt: true, durationMins: true },
    });
    const conflict = nearby.some((item) => {
      const itemEnd = item.endsAt ?? new Date(item.scheduledAt.getTime() + item.durationMins * 60_000);
      return item.scheduledAt < end && itemEnd > start;
    });
    if (conflict) {
      throw new BadRequestException('That time overlaps another scheduled interview for this recruiter or candidate');
    }
  }

  private owned(id: string) {
    return this.byId(id);
  }

  private async byId(id: string) {
    const interview = await this.prisma.interview.findUnique({ where: { id }, include: INTERVIEW_INCLUDE });
    if (!interview) throw new NotFoundException('Interview not found');
    return interview;
  }
}

function stamp(date: Date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcs(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}
