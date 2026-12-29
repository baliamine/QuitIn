'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { buttonClasses } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Feedback';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAuth } from '@/hooks/useAuth';
import { APPLICATION_LABELS, STATUS_CHIP } from '@/lib/applicationStatus';
import { timeAgo } from '@/lib/utils';
import type { Job } from '@/types';

export const JOB_TYPE_LABELS: Record<Job['type'], string> = {
  FULL_TIME: 'Full-time',
  PART_TIME: 'Part-time',
  CONTRACT: 'Contract',
  INTERNSHIP: 'Internship',
};

export { APPLICATION_LABELS } from '@/lib/applicationStatus';

export function salaryLabel(job: Job) {
  if (job.salaryMin == null && job.salaryMax == null) return null;
  if (job.salaryMin != null && job.salaryMax != null) return `$${job.salaryMin} – $${job.salaryMax}`;
  if (job.salaryMin != null) return `From $${job.salaryMin}`;
  return `Up to $${job.salaryMax}`;
}

const STATUS_STYLES = STATUS_CHIP;

export function JobCard({ job }: { job: Job }) {
  const { user } = useAuth();
  const [application, setApplication] = useState(job.myApplication ?? job.applications?.[0] ?? null);

  useEffect(() => {
    setApplication(job.myApplication ?? job.applications?.[0] ?? null);
  }, [job.id, job.myApplication, job.applications]);

  const isCompany = user?.role === 'COMPANY';
  const isOwner = user?.id === job.company.id;
  const companyName = job.company.profile?.company || `@${job.company.username}`;
  const salary = salaryLabel(job);
  const industry = job.company.profile?.industry;
  const hasApplied = Boolean(
    application && application.status !== 'WITHDRAWN' && application.status !== 'DRAFT',
  );
  const isDraft = application?.status === 'DRAFT';
  const canApply = user?.role === 'JOBSEEKER' && job.status === 'OPEN' && !hasApplied;

  return (
    <article className="group rounded-xl border border-border bg-surface p-4 transition-colors hover:border-strong sm:p-5">
      <div className="flex items-start gap-3 sm:gap-4">
        <Link href={`/profile/${job.company.username}`} className="shrink-0" aria-label={companyName}>
          <Avatar src={job.company.profile?.avatarUrl} name={companyName} size="lg" />
        </Link>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Link
                href={`/jobs/${job.id}`}
                className="block truncate text-base font-semibold text-foreground transition-colors group-hover:text-accent"
              >
                {job.title}
              </Link>
              <Link
                href={`/profile/${job.company.username}`}
                className="mt-0.5 block truncate text-sm text-muted hover:text-foreground"
              >
                {companyName}
                {industry ? ` · ${industry}` : ''}
              </Link>
            </div>
            <span className="shrink-0 text-xs text-subtle">{timeAgo(job.createdAt)}</span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-subtle">
            <span>{job.location}</span>
            <span aria-hidden>·</span>
            <span>{JOB_TYPE_LABELS[job.type]}</span>
            {job.company.profile?.companySize && (
              <>
                <span aria-hidden>·</span>
                <span>{job.company.profile.companySize} employees</span>
              </>
            )}
          </div>

          <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-muted">{job.description}</p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {salary && <Badge className="border-accent/25 bg-accent/5 text-accent">{salary}</Badge>}
            <StatusBadge kind="job" status={job.status} />
            {application && (
              <Badge className={STATUS_STYLES[application.status]}>
                {isDraft ? 'Draft' : hasApplied ? 'Applied' : 'Withdrawn'} · {APPLICATION_LABELS[application.status]}
              </Badge>
            )}
            {job._count != null && (
              <span className="text-xs text-subtle">
                {job._count.applications} applicant{job._count.applications === 1 ? '' : 's'}
              </span>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <span className="text-xs text-subtle">
              {job.status === 'OPEN' ? 'Actively hiring' : 'No longer accepting applications'}
            </span>
            <div className="flex items-center gap-2">
              <Link
                href={`/jobs/${job.id}`}
                className={buttonClasses('secondary', 'sm')}
              >
                {isCompany && isOwner ? 'Manage role' : 'View role'}
              </Link>
              {canApply && (
                <Link href={`/jobs/${job.id}/apply`} className={buttonClasses('primary', 'sm')}>
                  {isDraft ? 'Continue application' : 'Apply'}
                </Link>
              )}
              {!isCompany && hasApplied && (
                <span className="text-xs font-medium text-muted">In your applications</span>
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
