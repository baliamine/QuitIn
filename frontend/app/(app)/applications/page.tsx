'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge, EmptyState, Skeleton } from '@/components/ui/Feedback';
import { buttonClasses } from '@/components/ui/Button';
import { APPLICATION_LABELS, STATUS_CHIP, candidateNextAction } from '@/lib/applicationStatus';
import { applicationsService } from '@/lib/services';
import { RoleGate } from '@/components/layout/RoleGate';
import type { ApplicationStatus, JobApplication } from '@/types';

const FILTERS: ApplicationStatus[] = [
  'PENDING',
  'REVIEWED',
  'SHORTLISTED',
  'INTERVIEW',
  'INTERVIEW_COMPLETED',
  'ACCEPTED',
  'HIRED',
  'REJECTED',
  'WITHDRAWN',
  'DRAFT',
];

export default function ApplicationsPage() {
  const [rows, setRows] = useState<JobApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<ApplicationStatus | ''>('');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setLoading(true);
      applicationsService
        .mine({ q: query || undefined, status: status || undefined, take: 50 })
        .then((res) => {
          setRows(res.applications);
          setError(null);
        })
        .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load applications'))
        .finally(() => setLoading(false));
    }, 200);
    return () => window.clearTimeout(timer);
  }, [query, status]);

  return (
    <RoleGate role="JOBSEEKER" fallback="/pipeline">
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">My applications</h1>
          <p className="text-sm text-muted">Every status here is the same status the company sees.</p>
        </div>
        <Link href="/jobs" className={buttonClasses('primary', 'sm')}>
          Browse jobs
        </Link>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by role or company"
          aria-label="Search applications"
          className="h-10 flex-1 rounded-xl border border-border bg-surface px-3 text-sm focus-ring"
        />
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value as ApplicationStatus | '')}
          aria-label="Filter by status"
          className="h-10 rounded-xl border border-border bg-surface px-3 text-sm focus-ring"
        >
          <option value="">All statuses</option>
          {FILTERS.map((item) => (
            <option key={item} value={item}>
              {APPLICATION_LABELS[item]}
            </option>
          ))}
        </select>
      </div>
      {loading ? (
        <Skeleton className="h-40" />
      ) : error ? (
        <EmptyState title="Could not load applications" description={error} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No applications yet"
          description="When you apply to a role, its progress will show up in this table."
          action={
            <Link href="/jobs" className={buttonClasses('secondary', 'sm')}>
              Browse jobs
            </Link>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-elevated text-xs text-subtle">
              <tr>
                <th className="px-3 py-2 font-medium">Job title</th>
                <th className="px-3 py-2 font-medium">Company</th>
                <th className="px-3 py-2 font-medium">Applied</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Last update</th>
                <th className="px-3 py-2 font-medium">Next action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((application) => {
                const action = candidateNextAction(application.status);
                const href =
                  application.status === 'DRAFT' && application.job
                    ? `/jobs/${application.job.id}/apply`
                    : `/applications/${application.id}`;
                const company =
                  application.job?.company.profile?.company ||
                  (application.job ? `@${application.job.company.username}` : 'Company');
                return (
                  <tr key={application.id} className="border-t border-border">
                    <td className="px-3 py-3 font-medium text-foreground">{application.job?.title || 'Role'}</td>
                    <td className="px-3 py-3 text-muted">{company}</td>
                    <td className="px-3 py-3 text-muted">{new Date(application.createdAt).toLocaleDateString()}</td>
                    <td className="px-3 py-3">
                      <Badge className={STATUS_CHIP[application.status]}>{APPLICATION_LABELS[application.status]}</Badge>
                    </td>
                    <td className="px-3 py-3 text-muted">
                      {new Date(application.updatedAt || application.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-3 py-3">
                      <Link href={href} className="font-medium text-foreground underline-offset-2 hover:underline">
                        {action.label}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
    </RoleGate>
  );
}
