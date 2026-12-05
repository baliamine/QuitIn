import { BadRequestException } from '@nestjs/common';
import { ApplicationStatus } from '@prisma/client';

/**
 * Company moves follow the recruitment pipeline.
 * Rejection and hiring are terminal. An offer can still be hired or withdrawn.
 */
export const COMPANY_TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  DRAFT: [],
  PENDING: [
    ApplicationStatus.REVIEWED,
    ApplicationStatus.SHORTLISTED,
    ApplicationStatus.INTERVIEW,
    ApplicationStatus.REJECTED,
  ],
  REVIEWED: [
    ApplicationStatus.SHORTLISTED,
    ApplicationStatus.INTERVIEW,
    ApplicationStatus.REJECTED,
    ApplicationStatus.PENDING,
  ],
  SHORTLISTED: [
    ApplicationStatus.REVIEWED,
    ApplicationStatus.INTERVIEW,
    ApplicationStatus.REJECTED,
  ],
  INTERVIEW: [
    ApplicationStatus.INTERVIEW_COMPLETED,
    ApplicationStatus.SHORTLISTED,
    ApplicationStatus.ACCEPTED,
    ApplicationStatus.REJECTED,
  ],
  INTERVIEW_COMPLETED: [
    ApplicationStatus.ACCEPTED,
    ApplicationStatus.INTERVIEW,
    ApplicationStatus.SHORTLISTED,
    ApplicationStatus.REJECTED,
  ],
  ACCEPTED: [ApplicationStatus.HIRED, ApplicationStatus.REJECTED],
  HIRED: [],
  REJECTED: [],
  WITHDRAWN: [],
};

/** The candidate submits, withdraws, or reopens. They cannot advance the pipeline. */
export const CANDIDATE_TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  DRAFT: [ApplicationStatus.PENDING],
  PENDING: [ApplicationStatus.WITHDRAWN],
  REVIEWED: [ApplicationStatus.WITHDRAWN],
  SHORTLISTED: [ApplicationStatus.WITHDRAWN],
  INTERVIEW: [ApplicationStatus.WITHDRAWN],
  INTERVIEW_COMPLETED: [ApplicationStatus.WITHDRAWN],
  ACCEPTED: [ApplicationStatus.WITHDRAWN],
  HIRED: [],
  REJECTED: [],
  WITHDRAWN: [ApplicationStatus.DRAFT, ApplicationStatus.PENDING],
};

export function assertTransition(
  actor: 'candidate' | 'company',
  from: ApplicationStatus,
  to: ApplicationStatus,
) {
  const allowed = (actor === 'candidate' ? CANDIDATE_TRANSITIONS : COMPANY_TRANSITIONS)[from];
  if (!allowed?.includes(to)) {
    throw new BadRequestException(`Cannot change an application from ${from} to ${to}`);
  }
}
