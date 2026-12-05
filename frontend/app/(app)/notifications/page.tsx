'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { notificationsService, usersService } from '@/lib/services';
import { getSocket } from '@/lib/socket';
import { cn, timeAgo } from '@/lib/utils';
import type { FollowRequest, Notification } from '@/types';

const ICONS: Record<Notification['type'], string> = {
  LIKE: '♥',
  COMMENT: '💬',
  FOLLOW: '＋',
  MESSAGE: '✉',
  WELCOME: '★',
  REPOST: '🔁',
  FOLLOW_REQUEST: '🙋',
  FOLLOW_ACCEPTED: '✓',
  CALL: '📞',
  MEETING: '🗓',
  JOB_APPLICATION: '💼',
  JOB_APPLICATION_UPDATE: '📩',
  JOB_APPLICATION_ACCEPTED: '🎉',
  JOB_APPLICATION_REJECTED: '🚫',
  INTERVIEW_INVITATION: '🗓',
  JOB_OFFER: '📨',
  INTERVIEW_RESPONSE: '✓',
  INTERVIEW_UPDATED: '🗓',
  INTERVIEW_CANCELLED: '✕',
};

export default function NotificationsPage() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [followRequests, setFollowRequests] = useState<FollowRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [items, requests] = await Promise.all([
        notificationsService.list(),
        usersService.followRequests().catch(() => ({ requests: [] })),
      ]);
      setNotifications(items);
      setFollowRequests(requests.requests);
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

  async function openNotification(
    event: React.MouseEvent<HTMLAnchorElement>,
    notification: Notification,
    href: string,
  ) {
    event.preventDefault();
    try {
      await notificationsService.markRead(notification.id);
      setNotifications((prev) =>
        prev.map((item) => (item.id === notification.id ? { ...item, read: true } : item)),
      );
      router.push(href);
    } catch {
      // A stale notification is removed by the server; never navigate to it.
    }
  }

  async function markAll() {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    await notificationsService.markAllRead().catch(() => undefined);
  }

  async function handleFollowRequest(requestId: string, action: 'accept' | 'reject') {
    setBusyRequestId(requestId);
    try {
      if (action === 'accept') await usersService.acceptFollowRequest(requestId);
      else await usersService.rejectFollowRequest(requestId);
      setFollowRequests((prev) => prev.filter((r) => r.id !== requestId));
      setNotifications((prev) =>
        prev.map((n) =>
          n.type === 'FOLLOW_REQUEST' && n.actor?.id === followRequests.find((r) => r.id === requestId)?.user.id
            ? { ...n, read: true }
            : n,
        ),
      );
      void load();
    } finally {
      setBusyRequestId(null);
    }
  }

  const hasUnread = notifications.some((n) => !n.read);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-foreground">Notifications</h1>
        {hasUnread && (
          <Button size="sm" variant="secondary" onClick={() => void markAll()}>
            Mark all as read
          </Button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : notifications.length === 0 ? (
        <EmptyState
          title="No notifications yet"
          description="When someone follows you, likes or comments on your posts, you'll see it here."
        />
      ) : (
        <div className="space-y-2">
          {notifications.map((notification) => {
            // Deep links: messages/notifications about people go to the dedicated
            // messages page; likes/comments/reposts go to the post itself.
            let href = '/feed';
            if (notification.actor) {
              if (
                notification.type === 'MESSAGE' ||
                notification.type === 'FOLLOW_REQUEST' ||
                notification.type === 'CALL' ||
                notification.type === 'MEETING'
              ) {
                href = `/messages?to=${encodeURIComponent(notification.actor.username)}`;
              } else if (
                notification.type === 'FOLLOW' ||
                notification.type === 'FOLLOW_ACCEPTED'
              ) {
                href = `/profile/${notification.actor.username}`;
              }
            }
            if (
              (notification.type === 'LIKE' ||
                notification.type === 'COMMENT' ||
                notification.type === 'REPOST') &&
              notification.entityId
            ) {
              href = `/post/${notification.entityId}`;
            }
            if (
              (notification.type === 'JOB_APPLICATION' ||
                notification.type === 'JOB_APPLICATION_UPDATE' ||
                notification.type === 'JOB_APPLICATION_ACCEPTED' ||
                notification.type === 'JOB_APPLICATION_REJECTED' ||
                notification.type === 'INTERVIEW_INVITATION' ||
                notification.type === 'INTERVIEW_RESPONSE' ||
                notification.type === 'INTERVIEW_UPDATED' ||
                notification.type === 'INTERVIEW_CANCELLED' ||
                notification.type === 'JOB_OFFER') &&
              notification.entityId
            ) {
              href = `/applications/${notification.entityId}`;
            }
            const pendingRequest =
              notification.type === 'FOLLOW_REQUEST'
                ? followRequests.find((r) => r.user.id === notification.actor?.id)
                : null;
            return (
              <Link
                key={notification.id}
                href={href}
                prefetch={false}
                onClick={(event) => void openNotification(event, notification, href)}
                className={cn(
                  'flex items-start gap-3 rounded-xl border p-4 transition-colors',
                  notification.read
                    ? 'border-border bg-elevated/30 hover:bg-elevated/50 hover:border-strong'
                    : 'border-accent/30 bg-accent/10 hover:bg-accent/15',
                )}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-elevated text-sm">
                  <span aria-hidden>{ICONS[notification.type]}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {notification.actor && (
                      <Avatar
                        src={notification.actor.profile?.avatarUrl}
                        name={notification.actor.profile?.headline || notification.actor.username}
                        size="sm"
                      />
                    )}
                    <p className="text-sm text-foreground">
                      {notification.actor && (
                        <span className="font-semibold text-foreground">@{notification.actor.username} </span>
                      )}
                      {notification.message}
                    </p>
                  </div>
                  <p className="mt-1 text-xs text-subtle">{timeAgo(notification.createdAt)}</p>
                  {pendingRequest && (
                    <div className="mt-3 flex gap-2">
                      <Button
                        size="sm"
                        loading={busyRequestId === pendingRequest.id}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          void handleFollowRequest(pendingRequest.id, 'accept');
                        }}
                      >
                        Accept
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busyRequestId === pendingRequest.id}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          void handleFollowRequest(pendingRequest.id, 'reject');
                        }}
                      >
                        Decline
                      </Button>
                    </div>
                  )}
                </div>
                {!notification.read && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-accent" />}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
