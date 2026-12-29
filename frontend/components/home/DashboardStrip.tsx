'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Feedback';
import { getSocket } from '@/lib/socket';
import { APPLICATION_LABELS, STATUS_CHIP } from '@/lib/applicationStatus';
import { applicationsService, type HomeDashboard } from '@/lib/services';
import { useLocale } from '@/components/i18n/LocaleProvider';
import type { ApplicationStatus } from '@/types';

export function DashboardStrip({ initial }: { initial?: HomeDashboard | null }) {
  const { t } = useLocale();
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
    const timer = window.setInterval(refresh, 60_000);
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
          <h1 className="text-lg font-semibold text-foreground">
            {data.firstName ? t.dash.welcomeNamed(data.firstName) : t.dash.welcome}
          </h1>
          {data.empty && (
            <p className="mt-1 text-sm text-muted">{t.dash.empty}</p>
          )}
        </div>
        <Link href={data.primaryAction.href} className={buttonClasses('primary', 'sm', 'shrink-0 whitespace-nowrap')}>
          {data.primaryAction.label}
        </Link>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-3">
        {metrics.map((metric) => (
          <div key={metric.label} className="rounded-xl bg-elevated px-3 py-2">
            <dt className="text-[11px] font-medium leading-tight text-subtle">{metric.label}</dt>
            <dd className="mt-0.5 text-xl font-semibold tabular-nums text-foreground">{metric.value}</dd>
          </div>
        ))}
        <div className="rounded-xl bg-elevated px-3 py-2">
          <dt className="text-[11px] font-medium leading-tight text-subtle">Profile</dt>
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
        <RecentApplications data={data} />
      )}
    </section>
  );
}

function RecentApplications({ data }: { data: HomeDashboard }) {
  const recent = (data.recent ?? []).slice(0, 3);
  const counts = data.pipeline ?? {};
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0) || recent.length;
  const overflow = total > 3;
  const summary = Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([status, count]) => `${count} ${(APPLICATION_LABELS[status as ApplicationStatus] || status).toLowerCase()}`)
    .join(', ');
  const href = data.role === 'COMPANY' ? '/pipeline' : '/applications';

  return (
    <div className="mt-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-medium text-foreground">Recent applications</h2>
        {overflow && (
          <Link href={href} className="text-xs font-medium text-muted hover:text-foreground">
            See all
          </Link>
        )}
      </div>
      {overflow && (
        <p className="mt-1 text-sm text-muted">
          {total} in total{summary ? `: ${summary}` : ''}.
        </p>
      )}
      <ul className="mt-2 flex flex-wrap gap-2">
        {recent.map((item) => (
          <li key={item.id}>
            <Link
              href={`/applications/${item.id}`}
              className="inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-elevated px-2.5 py-1 text-xs text-foreground hover:border-strong"
            >
              <span className="truncate">
                {data.role === 'COMPANY' ? `@${item.applicant.username} · ` : ''}
                {item.job.title}
              </span>
              <span className={`${STATUS_CHIP[item.status]} rounded-full px-1.5 py-0.5 text-[10px]`}>
                {APPLICATION_LABELS[item.status]}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

