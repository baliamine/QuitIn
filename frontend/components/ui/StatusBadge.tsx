'use client';

import { useLocale } from '@/components/i18n/LocaleProvider';
import type { ApplicationStatus } from '@/types';
import { cn } from '@/lib/utils';

const APPLICATION_TONE: Record<ApplicationStatus, string> = {
  DRAFT: 'status-draft',
  PENDING: 'status-submitted',
  REVIEWED: 'status-viewed',
  SHORTLISTED: 'status-shortlisted',
  INTERVIEW: 'status-interview',
  INTERVIEW_COMPLETED: 'status-interview-done',
  ACCEPTED: 'status-offer',
  HIRED: 'status-hired',
  REJECTED: 'status-rejected',
  WITHDRAWN: 'status-withdrawn',
};

export function StatusBadge({
  kind = 'application',
  status,
  children,
  className,
}: {
  kind?: 'application' | 'job' | 'interview' | 'response';
  status: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const { t } = useLocale();
  const other: Record<string, string> = t.badge;
  const tone =
    kind === 'job'
      ? status === 'OPEN'
        ? 'status-open'
        : 'status-closed'
      : kind === 'interview'
        ? status === 'SCHEDULED'
          ? 'status-scheduled'
          : status === 'COMPLETED'
            ? 'status-completed'
            : 'status-cancelled'
        : kind === 'response'
          ? status === 'ACCEPTED'
            ? 'status-rsvp-accepted'
            : status === 'DECLINED'
              ? 'status-rsvp-declined'
              : 'status-rsvp-pending'
          : APPLICATION_TONE[status as ApplicationStatus] || 'status-draft';

  const label =
    children ??
    (kind === 'application' ? t.status[status as ApplicationStatus] : other[status]) ??
    status;

  return (
    <span className={cn('status-chip inline-flex items-center rounded-full px-2.5 py-0.5 text-xs', tone, className)}>
      {label}
    </span>
  );
}
