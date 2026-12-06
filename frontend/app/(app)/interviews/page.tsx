'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, buttonClasses } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/hooks/useAuth';
import { interviewsService, type InterviewItem } from '@/lib/services';

export default function InterviewsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<{ upcoming: InterviewItem[]; past: InterviewItem[]; cancelled: InterviewItem[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  function load() {
    setLoading(true);
    interviewsService
      .list()
      .then((res) => {
        setData(res);
        setError(null);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load interviews'))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  async function respond(id: string, response: 'ACCEPTED' | 'DECLINED') {
    try {
      await interviewsService.respond(id, response);
      toast.success(response === 'ACCEPTED' ? 'Interview accepted' : 'Interview declined');
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update the invitation');
    }
  }

  async function cancel(id: string) {
    if (!window.confirm('Cancel this interview? The candidate will be notified.')) return;
    try {
      await interviewsService.cancel(id);
      toast.success('Interview cancelled');
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not cancel the interview');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Interviews</h1>
        <p className="text-sm text-muted">Times are stored in UTC and shown in your browser timezone.</p>
      </div>
      {loading ? (
        <Skeleton className="h-40" />
      ) : error ? (
        <EmptyState title="Could not load interviews" description={error} />
      ) : (
        <>
          <Section title="Upcoming" empty="Interview invitations will appear here." items={data?.upcoming ?? []} />
          <Section title="Past" empty="Completed interviews will appear here." items={data?.past ?? []} />
          <Section title="Cancelled" empty="Cancelled interviews will appear here." items={data?.cancelled ?? []} />
        </>
      )}
    </div>
  );

  function Section({ title, empty, items }: { title: string; empty: string; items: InterviewItem[] }) {
    if (!items.length) return <EmptyState title={title} description={empty} />;
    return (
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-foreground">{title}</h2>
        {items.map((item) => {
          const company = item.application.job.company.profile?.company || `@${item.application.job.company.username}`;
          const start = new Date(item.scheduledAt);
          const end = item.endsAt ? new Date(item.endsAt) : null;
          return (
            <article key={item.id} className="rounded-xl border border-border bg-surface p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="font-medium text-foreground">{item.application.job.title}</p>
                  <p className="text-sm text-muted">{company}</p>
                  <p className="mt-2 text-sm text-foreground">
                    {start.toLocaleString()} {end ? `– ${end.toLocaleTimeString()}` : ''}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <StatusBadge kind="interview" status={item.status} />
                    <StatusBadge kind="response" status={item.response} />
                    <span className="status-viewed rounded-full px-2.5 py-0.5 text-xs font-semibold">{item.format}</span>
                  </div>
                  <p className="mt-1 text-xs text-subtle">{item.timezone}</p>
                  {item.meetingUrl && (
                    <a href={item.meetingUrl} className="mt-1 block text-sm text-foreground underline">
                      Meeting link
                    </a>
                  )}
                  {item.location && <p className="text-sm text-muted">{item.location}</p>}
                  {item.instructions && <p className="mt-2 text-sm text-muted">{item.instructions}</p>}
                  <p className="mt-2 text-sm text-muted">{item.message}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a className={buttonClasses('secondary', 'sm')} href={`/api/interviews/${item.id}/ics`}>
                    Add to calendar
                  </a>
                  <Link href={`/applications/${item.application.id}`} className={buttonClasses('ghost', 'sm')}>
                    Application
                  </Link>
                  {user?.role === 'JOBSEEKER' && item.status === 'SCHEDULED' && item.response === 'PENDING' && (
                    <>
                      <Button size="sm" onClick={() => void respond(item.id, 'ACCEPTED')}>
                        Accept
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => void respond(item.id, 'DECLINED')}>
                        Decline
                      </Button>
                    </>
                  )}
                  {user?.role === 'COMPANY' && item.status === 'SCHEDULED' && (
                    <Button size="sm" variant="danger" onClick={() => void cancel(item.id)}>
                      Cancel
                    </Button>
                  )}
                </div>
              </div>
              {item.calendarEventId ? (
                <p className="mt-3 text-xs text-subtle">Google Calendar event saved.</p>
              ) : (
                <p className="mt-3 text-xs text-subtle">No Google Calendar event yet. Use the ICS file or connect Google in Settings and retry from the application.</p>
              )}
            </article>
          );
        })}
      </section>
    );
  }
}
