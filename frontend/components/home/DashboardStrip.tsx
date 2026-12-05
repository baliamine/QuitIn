'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Feedback';
import { getSocket } from '@/lib/socket';
import { applicationsService, type HomeDashboard } from '@/lib/services';

export function DashboardStrip({ initial }: { initial?: HomeDashboard | null }) {
  const [data, setData] = useState<HomeDashboard | null>(initial ?? null);
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await applicationsService.dashboard();
      setData(next);
      setError(null);
    } catch (err) {
      setData((current) => {
        if (!current) {
          setError(err instanceof Error ? err.message : 'Could not load your dashboard');
        }
        return current;
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initial) void load();
  }, [initial, load]);

  useEffect(() => {
    const socket = getSocket();
    const refresh = () => void load();
    socket.on('notification:new', refresh);
    socket.on('application:updated', refresh);
    const timer = window.setInterval(refresh, 20_000);
    return () => {
      socket.off('notification:new', refresh);
      socket.off('application:updated', refresh);
      window.clearInterval(timer);
    };
  }, [load]);

  if (loading) {
    return (
      <section aria-busy="true" aria-label="Loading dashboard" className="rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow)]">
        <Skeleton className="h-4 w-32" />
        <div className="mt-4 grid grid-cols-3 gap-3">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      </section>
    );
  }

  if (error || !data) {
    return (
      <section role="alert" className="rounded-2xl border border-danger/30 bg-surface p-4">
        <p className="text-sm font-medium text-foreground">Dashboard unavailable</p>
        <p className="mt-1 text-sm text-muted">{error || 'Try again in a moment.'}</p>
        <button type="button" className={`${buttonClasses('secondary', 'sm')} mt-3`} onClick={() => void load()}>
          Retry
        </button>
      </section>
    );
  }

  const metrics = [
    {
      label: data.role === 'COMPANY' ? 'Applicants' : 'Applications',
      value: data.activeApplications,
    },
    { label: 'Interviews this week', value: data.interviewsThisWeek },
    { label: 'Unread messages', value: data.unreadMessages },
  ];

  return (
    <section className="rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow)] sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold text-foreground">{data.firstName}</h1>
          {data.empty && (
            <p className="mt-1 text-sm text-muted">No applications yet. Browse open roles when you are ready.</p>
          )}
        </div>
        <Link href={data.primaryAction.href} className={buttonClasses('primary', 'sm')}>
          {data.primaryAction.label}
        </Link>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {metrics.map((metric) => (
          <div key={metric.label} className="rounded-xl bg-elevated px-3 py-2">
            <dt className="truncate text-[11px] font-medium text-subtle">{metric.label}</dt>
            <dd className="mt-0.5 text-xl font-semibold tabular-nums text-foreground">{metric.value}</dd>
          </div>
        ))}
        <div className="rounded-xl bg-elevated px-3 py-2">
          <dt className="truncate text-[11px] font-medium text-subtle">Profile</dt>
          <dd className="mt-0.5 text-xl font-semibold tabular-nums text-foreground">{data.profileCompletion ?? 0}%</dd>
        </div>
      </dl>
      {data.pipeline && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {Object.entries(data.pipeline).map(([status, count]) => (
            <li key={status} className="rounded-full bg-elevated px-2 py-1 text-xs text-muted">
              {status.replaceAll('_', ' ').toLowerCase()} · {count}
            </li>
          ))}
        </ul>
      )}
      {data.upcoming && data.upcoming.length > 0 && (
        <div className="mt-4">
          <h2 className="text-sm font-medium text-foreground">Upcoming interviews</h2>
          <ul className="mt-2 space-y-1">
            {data.upcoming.map((item) => (
              <li key={item.id}>
                <Link href={`/interviews`} className="text-sm text-muted hover:text-foreground">
                  {item.application.job.title} · {new Date(item.scheduledAt).toLocaleString()}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.recent && data.recent.length > 0 && (
        <div className="mt-4">
          <h2 className="text-sm font-medium text-foreground">Recent applications</h2>
          <ul className="mt-2 space-y-1">
            {data.recent.map((item) => (
              <li key={item.id}>
                <Link href={`/applications/${item.id}`} className="text-sm text-muted hover:text-foreground">
                  {data.role === 'COMPANY' ? `@${item.applicant.username} · ` : ''}
                  {item.job.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
