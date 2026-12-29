import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  NOTIFICATION_NEW,
  NOTIFICATION_REMOVED,
  notificationEvents,
} from './notification-events';

interface CreateNotificationInput {
  type: NotificationType;
  message: string;
  actorId?: string;
  entityId?: string;
  /** Per-message events (e.g. chats) must never be collapsed. */
  dedupe?: boolean;
}

const POST_NOTIFICATION_TYPES: NotificationType[] = ['LIKE', 'COMMENT', 'REPOST'];
const JOB_NOTIFICATION_TYPES: NotificationType[] = [
  'JOB_APPLICATION',
  'JOB_APPLICATION_UPDATE',
  'JOB_APPLICATION_ACCEPTED',
  'JOB_APPLICATION_REJECTED',
  'INTERVIEW_INVITATION',
  'JOB_OFFER',
];
const ACTOR_REQUIRED_TYPES = new Set<NotificationType>([
  'FOLLOW',
  'FOLLOW_REQUEST',
  'FOLLOW_ACCEPTED',
  'MESSAGE',
  'CALL',
  'MEETING',
]);

type RemovableNotification = { id: string; userId: string };

type NotificationForValidation = {
  id: string;
  userId: string;
  type: NotificationType;
  entityId: string | null;
  actorId: string | null;
};

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  private async blockedActorIds(userId: string) {
    const blocks = await this.prisma.block.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    return blocks.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId));
  }

  private async emitCreated(
    userId: string,
    notification: {
      id: string;
      type: NotificationType;
      message: string;
      entityId: string | null;
      createdAt: Date;
    },
    actorId: string | null,
  ) {
    const actor = actorId
      ? await this.prisma.user.findUnique({
          where: { id: actorId },
          select: { username: true },
        })
      : null;
    notificationEvents.emit(NOTIFICATION_NEW, {
      userId,
      notification: {
        id: notification.id,
        type: notification.type,
        message: notification.message,
        entityId: notification.entityId,
        createdAt: notification.createdAt.toISOString(),
        read: false,
        actor,
      },
    });
  }

  async create(userId: string, input: CreateNotificationInput) {
    // Never notify a user about their own actions.
    if (input.actorId && input.actorId === userId) return null;

    // Blocking stops all further interactions, including notifications.
    if (input.actorId) {
      const block = await this.prisma.block.findFirst({
        where: {
          OR: [
            { blockerId: userId, blockedId: input.actorId },
            { blockerId: input.actorId, blockedId: userId },
          ],
        },
        select: { id: true },
      });
      if (block) return null;
    }

    // Collapse repeated identical actions (e.g. toggling a like) into one
    // notification instead of filling the list with generic duplicates.
    if (input.actorId && input.dedupe !== false) {
      const existing = await this.prisma.notification.findFirst({
        where: {
          userId,
          type: input.type,
          actorId: input.actorId,
          entityId: input.entityId ?? null,
          createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) },
        },
        orderBy: { createdAt: 'desc' },
      });
      if (existing) return existing;
    }

    const notification = await this.prisma.notification.create({
      data: {
        userId,
        actorId: input.actorId ?? null,
        type: input.type,
        message: input.message,
        entityId: input.entityId ?? null,
      },
    });
    await this.emitCreated(userId, notification, input.actorId ?? null);
    return notification;
  }

  /**
   * Remove matching notifications and tell any connected clients to drop them
   * immediately. Deletion paths use this so an old notification can never open
   * content that no longer exists.
   */
  async removeWhere(where: Prisma.NotificationWhereInput) {
    const rows = await this.prisma.notification.findMany({
      where,
      select: { id: true, userId: true },
    });
    return this.removeRows(rows);
  }

  async removeForEntity(entityId: string, types?: NotificationType[]) {
    return this.removeWhere({
      entityId,
      ...(types?.length ? { type: { in: types } } : {}),
    });
  }

  async removePostNotifications(postId: string) {
    return this.removeForEntity(postId, POST_NOTIFICATION_TYPES);
  }

  async removeJobNotifications(jobId: string) {
    return this.removeForEntity(jobId, JOB_NOTIFICATION_TYPES);
  }

  private async removeRows(rows: RemovableNotification[]) {
    if (!rows.length) return { count: 0, ids: [] as string[] };

    const ids = rows.map((row) => row.id);
    await this.prisma.notification.deleteMany({ where: { id: { in: ids } } });

    const byUser = new Map<string, string[]>();
    for (const row of rows) {
      const current = byUser.get(row.userId) ?? [];
      current.push(row.id);
      byUser.set(row.userId, current);
    }
    for (const [userId, notificationIds] of byUser) {
      notificationEvents.emit(NOTIFICATION_REMOVED, {
        userId,
        ids: notificationIds,
      });
    }

    return { count: rows.length, ids };
  }

  /**
   * A notification's entityId is intentionally polymorphic. Validate the
   * target before returning it and prune rows whose target has been deleted.
   * This also repairs notifications left behind by older deletion paths.
   */
  private async invalidRows(userId: string, rows: NotificationForValidation[]) {
    const invalid = new Set<string>();
    const postIds = new Set<string>();
    const applicationIds = new Set<string>();
    const messageEntityIds = new Set<string>();
    const callIds = new Set<string>();
    const meetingIds = new Set<string>();
    const followRequestActors = new Set<string>();

    for (const row of rows) {
      if (ACTOR_REQUIRED_TYPES.has(row.type) && !row.actorId) {
        invalid.add(row.id);
      }
      if (!row.entityId) continue;
      if (POST_NOTIFICATION_TYPES.includes(row.type)) postIds.add(row.entityId);
      else if (JOB_NOTIFICATION_TYPES.includes(row.type)) applicationIds.add(row.entityId);
      else if (row.type === 'MESSAGE') messageEntityIds.add(row.entityId);
      else if (row.type === 'CALL') callIds.add(row.entityId);
      else if (row.type === 'MEETING') meetingIds.add(row.entityId);
      else if (row.type === 'FOLLOW_REQUEST' && row.actorId) {
        followRequestActors.add(row.actorId);
      }
    }

    const [posts, applications, messages, calls, meetings, followRequests] = await Promise.all([
      postIds.size
        ? this.prisma.post.findMany({
            where: { id: { in: [...postIds] } },
            select: { id: true },
          })
        : [],
      applicationIds.size
        ? this.prisma.jobApplication.findMany({
            where: { id: { in: [...applicationIds] } },
            select: { id: true },
          })
        : [],
      messageEntityIds.size
        ? this.prisma.message.findMany({
            where: { id: { in: [...messageEntityIds] } },
            select: { id: true, deletedAt: true },
          })
        : [],
      callIds.size
        ? this.prisma.call.findMany({
            where: { id: { in: [...callIds] } },
            select: { id: true },
          })
        : [],
      meetingIds.size
        ? this.prisma.meeting.findMany({
            where: { id: { in: [...meetingIds] } },
            select: { id: true },
          })
        : [],
      followRequestActors.size
        ? this.prisma.followRequest.findMany({
            where: { targetId: userId, requesterId: { in: [...followRequestActors] } },
            select: { requesterId: true },
          })
        : [],
    ]);

    const postSet = new Set(posts.map((post) => post.id));
    const applicationSet = new Set(applications.map((application) => application.id));
    const messageMap = new Map(messages.map((message) => [message.id, message]));
    const callSet = new Set(calls.map((call) => call.id));
    const meetingSet = new Set(meetings.map((meeting) => meeting.id));
    const requestSet = new Set(followRequests.map((request) => request.requesterId));

    // Legacy message notifications used the conversation id rather than the
    // message id. Keep them only while the recipient still has the conversation.
    const legacyConversationIds = new Set<string>();
    for (const row of rows) {
      if (row.type !== 'MESSAGE' || !row.entityId) continue;
      if (!messageMap.has(row.entityId)) legacyConversationIds.add(row.entityId);
    }
    const activeConversations = legacyConversationIds.size
      ? await this.prisma.conversationParticipant.findMany({
          where: {
            userId,
            deletedAt: null,
            conversationId: { in: [...legacyConversationIds] },
          },
          select: { conversationId: true },
        })
      : [];
    const activeConversationSet = new Set(
      activeConversations.map((participant) => participant.conversationId),
    );

    for (const row of rows) {
      if (invalid.has(row.id)) continue;

      if (POST_NOTIFICATION_TYPES.includes(row.type)) {
        if (!row.entityId || !postSet.has(row.entityId)) invalid.add(row.id);
      } else if (JOB_NOTIFICATION_TYPES.includes(row.type)) {
        if (!row.entityId || !applicationSet.has(row.entityId)) invalid.add(row.id);
      } else if (row.type === 'MESSAGE') {
        if (!row.entityId) invalid.add(row.id);
        else {
          const message = messageMap.get(row.entityId);
          if (message) {
            if (message.deletedAt) invalid.add(row.id);
          } else if (!activeConversationSet.has(row.entityId)) {
            invalid.add(row.id);
          }
        }
      } else if (row.type === 'CALL') {
        if (!row.entityId || !callSet.has(row.entityId)) invalid.add(row.id);
      } else if (row.type === 'MEETING') {
        if (!row.entityId || !meetingSet.has(row.entityId)) invalid.add(row.id);
      } else if (row.type === 'FOLLOW_REQUEST') {
        if (!row.actorId || !requestSet.has(row.actorId)) invalid.add(row.id);
      }
    }

    return rows.filter((row) => invalid.has(row.id));
  }

  private async visibleNotifications(userId: string) {
    const blocked = await this.blockedActorIds(userId);
    const rows = await this.prisma.notification.findMany({
      where: {
        userId,
        OR: [{ actorId: null }, { actorId: { notIn: blocked } }],
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        actor: {
          select: {
            id: true,
            username: true,
            role: true,
            profile: { select: { avatarUrl: true, fullName: true, headline: true, company: true } },
          },
        },
      },
    });

    const stale = await this.invalidRows(userId, rows);
    if (stale.length) await this.removeRows(stale);
    const staleIds = new Set(stale.map((row) => row.id));
    return rows.filter((row) => !staleIds.has(row.id));
  }

  async listForUser(userId: string) {
    return this.visibleNotifications(userId);
  }

  async unreadCount(userId: string) {
    // The bell only needs a count. Validating every notification target is reserved
    // for the list, which is where stale rows are pruned.
    const blocked = await this.blockedActorIds(userId);
    const count = await this.prisma.notification.count({
      where: {
        userId,
        read: false,
        type: { not: 'MESSAGE' },
        ...(blocked.length
          ? { OR: [{ actorId: null }, { actorId: { notIn: blocked } }] }
          : {}),
      },
    });
    return { count };
  }

  async markRead(userId: string, id: string) {
    const notification = await this.prisma.notification.findUnique({ where: { id } });
    if (!notification || notification.userId !== userId) {
      throw new NotFoundException('Notification not found');
    }

    // Never mark or act on a stale link whose target has disappeared.
    const stale = await this.invalidRows(userId, [notification]);
    if (stale.length) {
      await this.removeRows(stale);
      throw new NotFoundException('Notification target no longer exists');
    }

    return this.prisma.notification.update({ where: { id }, data: { read: true } });
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, read: false },
      data: { read: true },
    });
    return { success: true };
  }

  async removeOne(userId: string, id: string) {
    const notification = await this.prisma.notification.findUnique({ where: { id } });
    if (!notification || notification.userId !== userId) {
      throw new NotFoundException('Notification not found');
    }
    await this.removeRows([{ id, userId }]);
    return { success: true };
  }

  async removeAll(userId: string) {
    const rows = await this.prisma.notification.findMany({
      where: { userId },
      select: { id: true, userId: true },
    });
    await this.removeRows(rows);
    return { success: true, count: rows.length };
  }
}
