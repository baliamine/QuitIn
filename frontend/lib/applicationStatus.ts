import type { ApplicationStatus } from '@/types';

export const APPLICATION_LABELS: Record<ApplicationStatus, string> = {
  DRAFT: 'Draft',
  PENDING: 'Submitted',
  REVIEWED: 'Under Review',
  SHORTLISTED: 'Shortlisted',
  INTERVIEW: 'Interview Scheduled',
  INTERVIEW_COMPLETED: 'Interview Completed',
  ACCEPTED: 'Offer Received',
  HIRED: 'Hired',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};

export const STATUS_CHIP: Record<ApplicationStatus, string> = {
  DRAFT: 'status-chip status-draft',
  PENDING: 'status-chip status-submitted',
  REVIEWED: 'status-chip status-viewed',
  SHORTLISTED: 'status-chip status-shortlisted',
  INTERVIEW: 'status-chip status-interview',
  INTERVIEW_COMPLETED: 'status-chip status-interview-done',
  ACCEPTED: 'status-chip status-offer',
  HIRED: 'status-chip status-hired',
  REJECTED: 'status-chip status-rejected',
  WITHDRAWN: 'status-chip status-withdrawn',
};

export const PIPELINE: ApplicationStatus[] = [
  'PENDING',
  'REVIEWED',
  'SHORTLISTED',
  'INTERVIEW',
  'INTERVIEW_COMPLETED',
  'ACCEPTED',
  'HIRED',
];

export const BOARD_COLUMNS: ApplicationStatus[] = [
  'PENDING',
  'REVIEWED',
  'SHORTLISTED',
  'INTERVIEW',
  'ACCEPTED',
  'HIRED',
  'REJECTED',
];

export const COMPANY_NEXT: Record<ApplicationStatus, ApplicationStatus[]> = {
  DRAFT: [],
  PENDING: ['REVIEWED', 'SHORTLISTED', 'INTERVIEW', 'REJECTED'],
  REVIEWED: ['SHORTLISTED', 'INTERVIEW', 'REJECTED', 'PENDING'],
  SHORTLISTED: ['REVIEWED', 'INTERVIEW', 'REJECTED'],
  INTERVIEW: ['INTERVIEW_COMPLETED', 'SHORTLISTED', 'ACCEPTED', 'REJECTED'],
  INTERVIEW_COMPLETED: ['ACCEPTED', 'INTERVIEW', 'SHORTLISTED', 'REJECTED'],
  ACCEPTED: ['HIRED', 'REJECTED'],
  HIRED: [],
  REJECTED: [],
  WITHDRAWN: [],
};

export function canCompanySet(from: ApplicationStatus, to: ApplicationStatus) {
  return COMPANY_NEXT[from].includes(to);
}

export function needsConfirm(status: ApplicationStatus) {
  return status === 'REJECTED' || status === 'HIRED';
}

export function candidateNextAction(status: ApplicationStatus): { href?: string; label: string } {
  if (status === 'DRAFT') return { label: 'Continue application' };
  if (status === 'INTERVIEW' || status === 'INTERVIEW_COMPLETED') return { label: 'View interview' };
  if (status === 'ACCEPTED') return { label: 'Review offer' };
  if (status === 'REJECTED' || status === 'WITHDRAWN' || status === 'HIRED') return { label: 'View details' };
  return { label: 'Track progress' };
}
