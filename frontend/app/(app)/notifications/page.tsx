'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Avatar } from '@/components/ui/Avatar';
import { Button, buttonClasses } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { useToast } from '@/components/ui/Toast';
import { notificationsService, usersService } from '@/lib/services';
import { getSocket } from '@/lib/socket';
import { displayNameForUser } from '@/lib/profileDisplay';
import { cn, formatDay, timeAgo } from '@/lib/utils';
import type { FollowRequest, Notification, NotificationType } from '@/types';

const JOB_TYPES = new Set<NotificationType>([
  'JOB_APPLICATION',
  'JOB_APPLICATION_UPDATE',
  'JOB_APPLICATION_ACCEPTED',
  'JOB_APPLICATION_REJECTED',
  'INTERVIEW_INVITATION',
  'JOB_OFFER',
  'INTERVIEW_RESPONSE',
  'INTERVIEW_UPDATED',
  'INTERVIEW_CANCELLED',
]);

const TONE: Record<NotificationType, string> = {
  LIKE: 'status-rejected',
  COMMENT: 'status-viewed',
  FOLLOW: 'status-shortlisted',
  MESSAGE: 'status-offer',
  WELCOME: 'status-hired',
  REPOST: 'status-interview',
  FOLLOW_REQUEST: 'status-submitted',
  FOLLOW_ACCEPTED: 'status-hired',
  CALL: 'status-offer',
  MEETING: 'status-interview',
  JOB_APPLICATION: 'status-viewed',
  JOB_APPLICATION_UPDATE: 'status-shortlisted',
  JOB_APPLICATION_ACCEPTED: 'status-hired',
  JOB_APPLICATION_REJECTED: 'status-rejected',
  INTERVIEW_INVITATION: 'status-interview',
  JOB_OFFER: 'status-offer',
  INTERVIEW_RESPONSE: 'status-interview-done',
  INTERVIEW_UPDATED: 'status-submitted',
  INTERVIEW_CANCELLED: 'status-withdrawn',
};

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'jobs', label: 'Jobs' },
  { id: 'people', label: 'People' },
] as const;

export default function NotificationsPage() {
  const router = useRouter();
  const toast = useToast();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [followRequests, setFollowRequests] = useState<FollowRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [items, requests] = await Promise.all([
        notificationsService.list(),
        usersService.followRequests().catch(() => ({ requests: [] })),
      ]);
      setNotifications(items);
      setFollowRequests(requests.requests);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load notifications');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const socket = getSocket();
    const onNew = () => void load();
    const onRemoved = (payload: { ids?: string[] }) => {
      const ids = payload?.ids ?? [];
      if (!ids.length) {
        void load();
        return;
      }
      const removed = new Set(ids);
      setNotifications((prev) => prev.filter((notification) => !removed.has(notification.id)));
    };
    const onFocus = () => void load();
    socket.on('notification:new', onNew);
    socket.on('notification:removed', onRemoved);
    window.addEventListener('focus', onFocus);
    return () => {
      socket.off('notification:new', onNew);
      socket.off('notification:removed', onRemoved);
      window.removeEventListener('focus', onFocus);
    };
  }, [load]);

  async function openNotification(notification: Notification, href: string) {
    try {
      await notificationsService.markRead(notification.id);
      setNotifications((prev) =>
        prev.map((item) => (item.id === notification.id ? { ...item, read: true } : item)),
      );
      router.push(href);
    } catch {
      toast.error('This notification is no longer available');
      setNotifications((prev) => prev.filter((item) => item.id !== notification.id));
    }
  }

  async function markAll() {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    await notificationsService.markAllRead().catch(() => undefined);
  }

  async function remove(notification: Notification) {
    const previous = notifications;
    setNotifications((prev) => prev.filter((item) => item.id !== notification.id));
    try {
      await notificationsService.remove(notification.id);
    } catch (err) {
      setNotifications(previous);
      toast.error(err instanceof Error ? err.message : 'Could not delete this notification');
    }
  }

  async function removeAll() {
    if (!notifications.length) return;
    if (!window.confirm('Delete every notification? This cannot be undone.')) return;
    const previous = notifications;
    setNotifications([]);
    try {
      await notificationsService.removeAll();
      toast.success('Notifications cleared');
    } catch (err) {
      setNotifications(previous);
      toast.error(err instanceof Error ? err.message : 'Could not clear notifications');
    }
  }

  async function handleFollowRequest(requestId: string, action: 'accept' | 'reject') {
    setBusyRequestId(requestId);
    try {
      if (action === 'accept') await usersService.acceptFollowRequest(requestId);
      else await usersService.rejectFollowRequest(requestId);
      setFollowRequests((prev) => prev.filter((r) => r.id !== requestId));
      void load();
    } finally {
      setBusyRequestId(null);
    }
  }

  const visible = useMemo(() => {
    return notifications.filter((notification) => {
      if (filter === 'unread') return !notification.read;
      if (filter === 'jobs') return JOB_TYPES.has(notification.type);
      if (filter === 'people') return !JOB_TYPES.has(notification.type);
      return true;
    });
  }, [notifications, filter]);

  const groups = useMemo(() => {
    const buckets = new Map<string, Notification[]>();
    for (const notification of visible) {
      const day = formatDay(notification.createdAt);
      const list = buckets.get(day) ?? [];
      list.push(notification);
      buckets.set(day, list);
    }
    return [...buckets.entries()];
  }, [visible]);

  const unread = notifications.filter((notification) => !notification.read).length;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={() => router.back()}
          className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border text-foreground hover:bg-elevated"
          aria-label="Go back"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
            <path d="M15 6 9 12l6 6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold text-foreground">Notifications</h1>
          <p className="text-sm text-muted">
            {unread === 0 ? 'You are caught up.' : `${unread} unread`}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={cn(
              'rounded-full px-3 py-1 text-xs font-semibold',
              filter === item.id ? 'status-shortlisted' : 'bg-elevated text-muted',
            )}
          >
            {item.label}
          </button>
        ))}
        <div className="ml-auto flex flex-wrap gap-2">
          {unread > 0 && (
            <Button size="sm" variant="secondary" onClick={() => void markAll()}>
              Mark all read
            </Button>
          )}
          {notifications.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => void removeAll()}>
              Delete all
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading notifications">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="flex gap-3 rounded-xl border border-border bg-surface p-4">
              <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <EmptyState
          title="Could not load notifications"
          description={error}
          action={
            <button type="button" className="text-sm font-medium text-accent hover:underline" onClick={() => void load()}>
              Try again
            </button>
          }
        />
      ) : notifications.length === 0 ? (
        <EmptyState
          title="No notifications yet"
          description="Applications, interviews, follows, and replies will collect here."
        />
      ) : visible.length === 0 ? (
        <EmptyState title="Nothing in this filter" description="Switch back to All to see the rest." />
      ) : (
        <div className="space-y-5">
          {groups.map(([day, items]) => (
            <section key={day} className="space-y-2">
              <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-subtle">{day}</h2>
              {items.map((notification) => {
                const href = destination(notification);
                const pendingRequest =
                  notification.type === 'FOLLOW_REQUEST'
                    ? followRequests.find((request) => request.user.id === notification.actor?.id)
                    : null;
                return (
                  <article
                    key={notification.id}
                    className={cn(
                      'flex flex-wrap items-start gap-3 rounded-2xl border p-3 sm:p-4',
                      notification.read ? 'border-border bg-surface' : 'border-transparent bg-[var(--lavender-bg)]/50',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl',
                        TONE[notification.type],
                      )}
                      aria-hidden
                    >
                      <TypeIcon type={notification.type} />
                    </span>
                    <button
                      type="button"
                      onClick={() => void openNotification(notification, href)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-start gap-2">
                        {notification.actor && (
                          <Avatar
                            src={notification.actor.profile?.avatarUrl}
                            name={displayNameForUser(notification.actor)}
                            size="sm"
                          />
                        )}
                        <p className="text-sm text-foreground">
                          {notification.actor && (
                            <span className="font-semibold">{displayNameForUser(notification.actor)} </span>
                          )}
                          {notification.message}
                        </p>
                      </div>
                      <p className="mt-1 text-xs text-subtle">{timeAgo(notification.createdAt)}</p>
                    </button>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      {!notification.read && <span className="h-2 w-2 rounded-full bg-[var(--lavender-fg)]" aria-label="Unread" />}
                      <button
                        type="button"
                        className="rounded-lg px-2 py-1 text-xs text-muted hover:bg-elevated hover:text-foreground"
                        onClick={() => void remove(notification)}
                      >
                        Delete
                      </button>
                    </div>
                    {pendingRequest && (
                      <div className="flex w-full basis-full gap-2 pl-[3.25rem]">
                        <Button
                          size="sm"
                          loading={busyRequestId === pendingRequest.id}
                          onClick={() => void handleFollowRequest(pendingRequest.id, 'accept')}
                        >
                          Accept
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busyRequestId === pendingRequest.id}
                          onClick={() => void handleFollowRequest(pendingRequest.id, 'reject')}
                        >
                          Decline
                        </Button>
                      </div>
                    )}
                  </article>
                );
              })}
            </section>
          ))}
        </div>
      )}
      <p className="text-center text-xs text-subtle">
        <Link href="/feed" className={buttonClasses('ghost', 'sm')}>
          Back to overview
        </Link>
      </p>
    </div>
  );
}

function destination(notification: Notification) {
  if (
    JOB_TYPES.has(notification.type) &&
    notification.entityId
  ) {
    return `/applications/${notification.entityId}`;
  }
  if (
    (notification.type === 'LIKE' || notification.type === 'COMMENT' || notification.type === 'REPOST') &&
    notification.entityId
  ) {
    return `/post/${notification.entityId}`;
  }
  if (notification.type === 'WELCOME') return '/settings';
  if (!notification.actor) return '/feed';
  if (
    notification.type === 'MESSAGE' ||
    notification.type === 'FOLLOW_REQUEST' ||
    notification.type === 'CALL' ||
    notification.type === 'MEETING'
  ) {
    return `/messages?to=${encodeURIComponent(notification.actor.username)}`;
  }
  if (notification.type === 'FOLLOW' || notification.type === 'FOLLOW_ACCEPTED') {
    return `/profile/${notification.actor.username}`;
  }
  return '/feed';
}

function TypeIcon({ type }: { type: NotificationType }) {
  const path =
    type === 'LIKE'
      ? 'M12 20s-7-4.4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.6-7 9-7 9Z'
      : type === 'COMMENT'
        ? 'M6 17.5 4 20l2.2-1.2A8 8 0 1 0 6 17.5Z'
        : type === 'MESSAGE' || type === 'JOB_OFFER'
          ? 'M4 6h16v10H7l-3 3V6Z'
          : JOB_TYPES.has(type)
            ? 'M4 8h16v11H4zM9 8V6h6v2'
            : 'M12 12a3.5 3.5 0 1 0-3.5-3.5A3.5 3.5 0 0 0 12 12Zm-6 8c.6-2.6 2.8-4 6-4s5.4 1.4 6 4';
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <path d={path} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
