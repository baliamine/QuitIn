'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { useToast } from '@/components/ui/Toast';
import { APPLICATION_LABELS, BOARD_COLUMNS, STATUS_CHIP, needsConfirm } from '@/lib/applicationStatus';
import { applicationsService, jobsService } from '@/lib/services';
import { RoleGate } from '@/components/layout/RoleGate';
import { getSocket } from '@/lib/socket';
import type { ApplicationStatus } from '@/types';

type Row = Awaited<ReturnType<typeof applicationsService.pipeline>>['applications'][number];

export default function PipelinePage() {
  const toast = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [jobs, setJobs] = useState<{ id: string; title: string }[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [jobId, setJobId] = useState('');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'board' | 'table'>('board');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await applicationsService.pipeline({
        jobId: jobId || undefined,
        q: query || undefined,
        take: 50,
      });
      setRows(res.applications);
      setJobs(res.jobs);
      setCounts(res.counts);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the pipeline');
    } finally {
      setLoading(false);
    }
  }, [jobId, query]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 200);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    const socket = getSocket();
    const refresh = () => void load();
    socket.on('application:updated', refresh);
    return () => {
      socket.off('application:updated', refresh);
    };
  }, [load]);

  const grouped = useMemo(
    () => BOARD_COLUMNS.map((status) => ({ status, items: rows.filter((row) => columnOf(row.status) === status) })),
    [rows],
  );

  async function move(row: Row, status: ApplicationStatus) {
    if (row.status === status) return;
    if (!needsConfirm(status) && status === row.status) return;
    if (needsConfirm(status)) {
      const label = status === 'HIRED' ? 'hire this candidate' : 'reject this candidate';
      if (!window.confirm(`Confirm you want to ${label}. They will be notified.`)) return;
    }
    try {
      await jobsService.setApplicationStatus(row.jobId, row.id, status);
      toast.success(`Moved to ${APPLICATION_LABELS[status]}`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'That status change is not allowed');
    }
  }

  return (
    <RoleGate role="COMPANY" fallback="/applications">
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Recruitment pipeline</h1>
          <p className="text-sm text-muted">Move candidates here. Their application page updates immediately.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={buttonClasses(view === 'board' ? 'primary' : 'secondary', 'sm')} onClick={() => setView('board')}>
            Board
          </button>
          <button type="button" className={buttonClasses(view === 'table' ? 'primary' : 'secondary', 'sm')} onClick={() => setView('table')}>
            Table
          </button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {BOARD_COLUMNS.map((status) => (
          <div key={status} className={`rounded-xl px-3 py-2 ${STATUS_CHIP[status]}`}>
            <p className="truncate text-[11px] font-medium">{APPLICATION_LABELS[status]}</p>
            <p className="text-lg font-semibold tabular-nums">{counts[status] ?? 0}</p>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search candidates"
          aria-label="Search candidates"
          className="h-10 flex-1 rounded-xl border border-border bg-surface px-3 text-sm focus-ring"
        />
        <select
          value={jobId}
          onChange={(event) => setJobId(event.target.value)}
          aria-label="Filter by job"
          className="h-10 rounded-xl border border-border bg-surface px-3 text-sm focus-ring"
        >
          <option value="">All job offers</option>
          {jobs.map((job) => (
            <option key={job.id} value={job.id}>
              {job.title}
            </option>
          ))}
        </select>
      </div>
      {loading ? (
        <Skeleton className="h-48" />
      ) : error ? (
        <EmptyState title="Pipeline unavailable" description={error} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No candidates yet"
          description="Publish a job offer and applications will appear in this pipeline."
          action={
            <Link href="/jobs/new" className={buttonClasses('primary', 'sm')}>
              Post a job
            </Link>
          }
        />
      ) : view === 'table' ? (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-elevated text-xs text-subtle">
              <tr>
                <th className="px-3 py-2">Candidate</th>
                <th className="px-3 py-2">Role</th>
                <th className="px-3 py-2">Applied</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Move to</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="px-3 py-2">
                    <Link href={`/applications/${row.id}`} className="font-medium hover:underline">
                      @{row.applicant.username}
                    </Link>
                    <p className="text-xs text-subtle">{row.applicant.profile?.headline || 'No headline'}</p>
                  </td>
                  <td className="px-3 py-2">{row.job.title}</td>
                  <td className="px-3 py-2">{new Date(row.createdAt).toLocaleDateString()}</td>
                  <td className="px-3 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_CHIP[row.status]}`}>
                      {APPLICATION_LABELS[row.status]}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <select
                      aria-label={`Move @${row.applicant.username}`}
                      value={row.status}
                      onChange={(event) => void move(row, event.target.value as ApplicationStatus)}
                      className="h-8 rounded-lg border border-border bg-surface px-2 text-xs"
                    >
                      {(['PENDING', 'REVIEWED', 'SHORTLISTED', 'INTERVIEW', 'INTERVIEW_COMPLETED', 'ACCEPTED', 'HIRED', 'REJECTED'] as ApplicationStatus[]).map((status) => (
                        <option key={status} value={status}>
                          {APPLICATION_LABELS[status]}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {grouped.map((column) => (
            <section
              key={column.status}
              className="w-64 shrink-0 rounded-xl bg-elevated p-2"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const id = event.dataTransfer.getData('applicationId');
                const row = rows.find((item) => item.id === id);
                if (row) void move(row, column.status);
              }}
            >
              <h2 className={`rounded-lg px-2 py-1.5 text-xs font-semibold ${STATUS_CHIP[column.status]}`}>
                {APPLICATION_LABELS[column.status]} · {column.items.length}
              </h2>
              <div className="space-y-2">
                {column.items.length === 0 && <p className="px-1 py-4 text-xs text-subtle">Empty</p>}
                {column.items.map((row) => (
                  <article
                    key={row.id}
                    draggable
                    onDragStart={(event) => event.dataTransfer.setData('applicationId', row.id)}
                    className="cursor-grab rounded-xl border border-border bg-surface p-3"
                  >
                    <Link href={`/applications/${row.id}`} className="text-sm font-medium hover:underline">
                      @{row.applicant.username}
                    </Link>
                    <p className="mt-1 text-xs text-subtle">{row.applicant.profile?.headline || 'No headline'}</p>
                    <p className="mt-1 text-xs text-muted">{row.job.title}</p>
                    <p className="mt-2 text-[11px] text-subtle">
                      {row.hasCv ? 'CV attached' : 'No CV'} · {new Date(row.createdAt).toLocaleDateString()}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
    </RoleGate>
  );
}

function columnOf(status: ApplicationStatus): ApplicationStatus {
  if (status === 'INTERVIEW_COMPLETED') return 'INTERVIEW';
  if (BOARD_COLUMNS.includes(status)) return status;
  return 'PENDING';
}
