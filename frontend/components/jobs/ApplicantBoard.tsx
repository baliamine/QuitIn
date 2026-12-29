'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Button, buttonClasses } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { APPLICATION_LABELS, STATUS_CHIP } from '@/lib/applicationStatus';
import { applicationsService, jobsService } from '@/lib/services';
import { getSocket } from '@/lib/socket';
import type { ApplicationStatus, JobApplication } from '@/types';

const COLUMNS: ApplicationStatus[] = [
  'PENDING',
  'REVIEWED',
  'SHORTLISTED',
  'INTERVIEW',
  'INTERVIEW_COMPLETED',
  'ACCEPTED',
  'HIRED',
  'REJECTED',
];

export function ApplicantBoard({ jobId }: { jobId: string }) {
  const toast = useToast();
  const [title, setTitle] = useState('Applicants');
  const [rows, setRows] = useState<JobApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest' | 'rating'>('newest');
  const [view, setView] = useState<'board' | 'table'>('board');
  const [selected, setSelected] = useState<string[]>([]);
  const [forbidden, setForbidden] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const job = await jobsService.get(jobId);
      setTitle(job.title);
      const res = await applicationsService.forJob(jobId, { q: query || undefined, sort, take: 50 });
      setRows(res.applications);
      setForbidden(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not load applicants';
      if (/own this job|access/i.test(message)) setForbidden(true);
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [jobId, query, sort]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 250);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    const socket = getSocket();
    const refresh = () => void load();
    socket.on('application:updated', refresh);
    const timer = window.setInterval(refresh, 20_000);
    return () => {
      socket.off('application:updated', refresh);
      window.clearInterval(timer);
    };
  }, [load]);

  const grouped = useMemo(() => {
    return COLUMNS.map((status) => ({
      status,
      items: rows.filter((row) => row.status === status),
    }));
  }, [rows]);

  async function bulk(status: ApplicationStatus) {
    if (!selected.length) return;
    try {
      const result = await applicationsService.bulk(selected, status);
      const failed = result.results.filter((item) => !item.ok).length;
      toast.success(failed ? `Updated ${result.results.length - failed}, ${failed} skipped` : 'Applications updated');
      setSelected([]);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update those applications');
    }
  }

  if (loading) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (forbidden) {
    return <EmptyState title="You cannot review these applicants" description="This role belongs to another company." />;
  }

  if (error && rows.length === 0) {
    return (
      <EmptyState
        title="Could not load applicants"
        description={error}
        action={
          <button type="button" className={buttonClasses('secondary', 'sm')} onClick={() => void load()}>
            Retry
          </button>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link href={`/jobs/${jobId}`} className="text-sm text-muted hover:underline">
            Back to role
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-foreground">{title}</h1>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant={view === 'board' ? 'primary' : 'secondary'} onClick={() => setView('board')}>
            Board
          </Button>
          <Button size="sm" variant={view === 'table' ? 'primary' : 'secondary'} onClick={() => setView('table')}>
            Table
          </Button>
        </div>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          name="applicant-search"
          aria-label="Search applicants"
          placeholder="Search by name"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          aria-label="Sort applicants"
          value={sort}
          onChange={(event) => setSort(event.target.value as typeof sort)}
          className="h-10 rounded-xl border border-border bg-elevated px-3 text-sm focus-ring"
        >
          <option value="newest">Newest</option>
          <option value="oldest">Oldest</option>
          <option value="rating">Highest rating</option>
        </select>
      </div>
      {selected.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface p-3">
          <span className="text-sm text-foreground">{selected.length} selected</span>
          <Button size="sm" variant="secondary" onClick={() => void bulk('SHORTLISTED')}>
            Shortlist
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void bulk('REJECTED')}>
            Reject
          </Button>
        </div>
      )}
      {rows.length === 0 ? (
        <EmptyState title="No applicants yet" description="New applications will show up here." />
      ) : view === 'board' ? (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {grouped.map((column) => (
            <section key={column.status} className="w-64 shrink-0 rounded-xl bg-elevated p-2">
              <h2 className={`rounded-lg px-2 py-1.5 text-xs font-semibold ${STATUS_CHIP[column.status]}`}>
                {APPLICATION_LABELS[column.status]} · {column.items.length}
              </h2>
              <div className="space-y-2">
                {column.items.map((application) => (
                  <article key={application.id} className="rounded-xl border border-border bg-surface p-3">
                    <label className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={selected.includes(application.id)}
                        onChange={() =>
                          setSelected((current) =>
                            current.includes(application.id)
                              ? current.filter((id) => id !== application.id)
                              : [...current, application.id],
                          )
                        }
                        aria-label={`Select @${application.applicant?.username}`}
                      />
                      <span>
                        <Link href={`/applications/${application.id}`} className="font-medium text-foreground hover:underline">
                          @{application.applicant?.username}
                        </Link>
                        <span className="mt-1 block text-xs text-subtle">
                          {application.applicant?.profile?.headline || 'No headline'}
                        </span>
                      </span>
                    </label>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-elevated text-xs text-subtle">
              <tr>
                <th className="px-3 py-2">Candidate</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Rating</th>
                <th className="px-3 py-2">Applied</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((application) => (
                <tr key={application.id} className="border-t border-border">
                  <td className="px-3 py-2">
                    <Link href={`/applications/${application.id}`} className="font-medium hover:underline">
                      @{application.applicant?.username}
                    </Link>
                  </td>
                  <td className="px-3 py-2">
                    <span className={`status-chip rounded-full px-2 py-0.5 text-xs ${STATUS_CHIP[application.status]}`}>
                      {APPLICATION_LABELS[application.status]}
                    </span>
                  </td>
                  <td className="px-3 py-2">{application.rating ?? '—'}</td>
                  <td className="px-3 py-2">{new Date(application.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
