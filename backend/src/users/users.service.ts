import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { isPasswordCredential, verifyPassword } from '../auth/password';
import { NotificationsService } from '../notifications/notifications.service';
import { UpdateProfileDto, ExperienceDto, EducationDto } from './dto/profile.dto';
import { searchTokens } from '../common/search-text';

export const PUBLIC_USER_SELECT = {
  id: true,
  username: true,
  role: true,
  createdAt: true,
  lastActiveAt: true,
  profile: {
    include: {
      skills: true,
      experiences: { orderBy: { startDate: 'desc' } },
      educations: { orderBy: { startDate: 'desc' } },
    },
  },
  _count: {
    select: { posts: true, followers: true, following: true },
  },
} satisfies Prisma.UserSelect;

const RESERVED_USERNAMES = new Set([
  'me',
  'search',
  'suggestions',
  'blocked',
  'followers',
  'following',
  'settings',
  'admin',
  'api',
  'login',
  'register',
]);

const USER_CARD_SELECT = {
  id: true,
  username: true,
  role: true,
  lastActiveAt: true,
  profile: {
    select: {
      avatarUrl: true,
      fullName: true,
      headline: true,
      bio: true,
      location: true,
      company: true,
      industry: true,
      companySize: true,
      visibility: true,
    },
  },
  _count: { select: { followers: true, posts: true } },
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  private async getProfileOrThrow(userId: string) {
    const profile = await this.prisma.profile.findUnique({ where: { userId } });
    if (!profile) {
      throw new NotFoundException('Profile not found');
    }
    return profile;
  }

  private normalizeUsername(value: string) {
    const username = value.toLowerCase().trim();
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
      throw new BadRequestException('Use 3-30 letters, numbers, dots, dashes or underscores');
    }
    if (RESERVED_USERNAMES.has(username)) {
      throw new BadRequestException('This name is reserved');
    }
    return username;
  }

  private async assertJobseeker(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (user?.role === 'COMPANY') {
      throw new ForbiddenException('Company accounts do not use experience or education entries');
    }
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const profile = await this.getProfileOrThrow(userId);
    const { skills, username, avatarUrl, fullName, ...rest } = dto;
    if (avatarUrl !== undefined && avatarUrl !== null && avatarUrl.trim() === '') {
      throw new BadRequestException('Invalid profile picture URL');
    }
    if (
      avatarUrl &&
      (!avatarUrl.startsWith('/uploads/avatars/') || avatarUrl.includes('..'))
    ) {
      throw new BadRequestException('Invalid profile picture URL');
    }
    if (rest.website) {
      try {
        const parsed = new URL(rest.website);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          throw new Error('invalid');
        }
      } catch {
        throw new BadRequestException('Website must be an http or https URL');
      }
    }
    const nextFullName = fullName === undefined ? undefined : fullName.trim() || null;

    return this.prisma.$transaction(async (tx) => {
      const normalizedUsername = username === undefined ? undefined : this.normalizeUsername(username);

      if (normalizedUsername) {
        const taken = await tx.user.findFirst({
          where: { username: normalizedUsername, id: { not: userId } },
          select: { id: true },
        });
        if (taken) throw new ConflictException('This username is already taken');
        await tx.user.update({
          where: { id: userId },
          data: { username: normalizedUsername },
        });
      }

      await tx.profile.update({
        where: { id: profile.id },
        data: {
          ...rest,
          ...(nextFullName !== undefined ? { fullName: nextFullName } : {}),
          ...(avatarUrl !== undefined ? { avatarUrl } : {}),
        },
      });

      if (skills) {
        const cleaned = Array.from(
          new Set(skills.map((s) => s.trim()).filter((s) => s.length > 0)),
        );
        await tx.skill.deleteMany({ where: { profileId: profile.id } });
        if (cleaned.length > 0) {
          await tx.skill.createMany({
            data: cleaned.map((name) => ({ profileId: profile.id, name })),
          });
        }
      }

      return tx.profile.findUnique({
        where: { id: profile.id },
        include: { skills: true, experiences: true, educations: true },
      });
    });
  }

  async addExperience(userId: string, dto: ExperienceDto) {
    await this.assertJobseeker(userId);
    const profile = await this.getProfileOrThrow(userId);
    const current = dto.current ?? false;
    this.assertDates(dto.startDate, current ? undefined : dto.endDate);
    return this.prisma.experience.create({
      data: {
        profileId: profile.id,
        title: dto.title,
        company: dto.company,
        location: dto.location,
        description: dto.description,
        startDate: dto.startDate ? new Date(dto.startDate) : null,
        endDate: current || !dto.endDate ? null : new Date(dto.endDate),
        current,
      },
    });
  }

  async updateExperience(userId: string, id: string, dto: ExperienceDto) {
    await this.assertJobseeker(userId);
    const profile = await this.getProfileOrThrow(userId);
    const experience = await this.prisma.experience.findUnique({ where: { id } });
    if (!experience || experience.profileId !== profile.id) {
      throw new ForbiddenException('You cannot modify this experience');
    }
    const current = dto.current ?? false;
    this.assertDates(dto.startDate, current ? undefined : dto.endDate);
    return this.prisma.experience.update({
      where: { id },
      data: {
        title: dto.title,
        company: dto.company,
        location: dto.location,
        description: dto.description,
        startDate: dto.startDate ? new Date(dto.startDate) : null,
        endDate: current || !dto.endDate ? null : new Date(dto.endDate),
        current,
      },
    });
  }

  async deleteExperience(userId: string, id: string) {
    await this.assertJobseeker(userId);
    const profile = await this.getProfileOrThrow(userId);
    const experience = await this.prisma.experience.findUnique({ where: { id } });
    if (!experience || experience.profileId !== profile.id) {
      throw new ForbiddenException('You cannot delete this experience');
    }
    await this.prisma.experience.delete({ where: { id } });
    return { success: true };
  }

  async addEducation(userId: string, dto: EducationDto) {
    await this.assertJobseeker(userId);
    const profile = await this.getProfileOrThrow(userId);
    this.assertDates(dto.startDate, dto.endDate);
    return this.prisma.education.create({
      data: {
        profileId: profile.id,
        school: dto.school,
        degree: dto.degree,
        fieldOfStudy: dto.fieldOfStudy,
        startDate: dto.startDate ? new Date(dto.startDate) : null,
        endDate: dto.endDate ? new Date(dto.endDate) : null,
      },
    });
  }

  async updateEducation(userId: string, id: string, dto: EducationDto) {
    await this.assertJobseeker(userId);
    const profile = await this.getProfileOrThrow(userId);
    const education = await this.prisma.education.findUnique({ where: { id } });
    if (!education || education.profileId !== profile.id) {
      throw new ForbiddenException('You cannot modify this education');
    }
    this.assertDates(dto.startDate, dto.endDate);
    return this.prisma.education.update({
      where: { id },
      data: {
        school: dto.school,
        degree: dto.degree,
        fieldOfStudy: dto.fieldOfStudy,
        startDate: dto.startDate ? new Date(dto.startDate) : null,
        endDate: dto.endDate ? new Date(dto.endDate) : null,
      },
    });
  }

  async deleteEducation(userId: string, id: string) {
    await this.assertJobseeker(userId);
    const profile = await this.getProfileOrThrow(userId);
    const education = await this.prisma.education.findUnique({ where: { id } });
    if (!education || education.profileId !== profile.id) {
      throw new ForbiddenException('You cannot delete this education');
    }
    await this.prisma.education.delete({ where: { id } });
    return { success: true };
  }

  async getByUsername(username: string, currentUserId: string) {
    const user = await this.prisma.user.findUnique({
      where: { username: username.toLowerCase() },
      select: PUBLIC_USER_SELECT,
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const [isFollowing, request, incomingRequest, blockByMe, blockOfMe] = await Promise.all([
      currentUserId
        ? this.prisma.follow.findUnique({
            where: {
              followerId_followingId: {
                followerId: currentUserId,
                followingId: user.id,
              },
            },
            select: { id: true },
          })
        : null,
      currentUserId
        ? this.prisma.followRequest.findUnique({
            where: {
              requesterId_targetId: { requesterId: currentUserId, targetId: user.id },
            },
            select: { id: true },
          })
        : null,
      currentUserId
        ? this.prisma.followRequest.findUnique({
            where: {
              requesterId_targetId: { requesterId: user.id, targetId: currentUserId },
            },
            select: { id: true },
          })
        : null,
      currentUserId
        ? this.prisma.block.findUnique({
            where: {
              blockerId_blockedId: { blockerId: currentUserId, blockedId: user.id },
            },
            select: { id: true },
          })
        : null,
      currentUserId
        ? this.prisma.block.findUnique({
            where: {
              blockerId_blockedId: { blockerId: user.id, blockedId: currentUserId },
            },
            select: { id: true },
          })
        : null,
    ]);

    const isSelf = user.id === currentUserId;
    const canViewDetails = isSelf || Boolean(isFollowing) || user.profile?.visibility !== 'PRIVATE';
    const profile = user.profile
      ? {
          ...user.profile,
          contactEmail: isSelf || Boolean(isFollowing) ? user.profile.contactEmail : null,
          ...(canViewDetails
            ? {}
            : {
                bio: null,
                website: null,
                contactEmail: null,
                culture: null,
                benefits: null,
                skills: [],
                experiences: [],
                educations: [],
              }),
        }
      : null;

    return {
      ...user,
      profile,
      isFollowing: Boolean(isFollowing),
      isRequested: Boolean(request),
      incomingFollowRequestId: incomingRequest?.id ?? null,
      isBlockedByMe: Boolean(blockByMe),
      hasBlockedMe: Boolean(blockOfMe),
      canMessage: !blockByMe && !blockOfMe && !isSelf,
      isSelf,
    };
  }

  private async blockedIds(userId: string) {
    const blocks = await this.prisma.block.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    return blocks.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId));
  }

  async search(
    currentUserId: string,
    q: string | undefined,
    take = 20,
    skip = 0,
    role?: UserRole,
  ) {
    const query = (q ?? '').trim();
    const blocked = await this.blockedIds(currentUserId);
    const base: Prisma.UserWhereInput[] = [
      { id: { not: currentUserId } },
      ...(blocked.length ? [{ id: { notIn: blocked } }] : []),
      ...(role ? [{ role }] : []),
    ];
    const where: Prisma.UserWhereInput = query
      ? {
          AND: [
            ...base,
            ...searchTokens(query).map((token) => ({
              OR: [
                { username: { contains: token, mode: 'insensitive' as const } },
                { profile: { is: { fullName: { contains: token, mode: 'insensitive' as const } } } },
                { profile: { is: { headline: { contains: token, mode: 'insensitive' as const } } } },
                { profile: { is: { bio: { contains: token, mode: 'insensitive' as const } } } },
                { profile: { is: { company: { contains: token, mode: 'insensitive' as const } } } },
                { profile: { is: { industry: { contains: token, mode: 'insensitive' as const } } } },
                { profile: { is: { location: { contains: token, mode: 'insensitive' as const } } } },
                { profile: { is: { skills: { some: { name: { contains: token, mode: 'insensitive' as const } } } } } },
              ],
            })),
          ],
        }
      : { AND: base };

    const users = await this.prisma.user.findMany({
      where,
      select: USER_CARD_SELECT,
      take: Math.min(take, 50),
      skip,
      orderBy: { createdAt: 'desc' },
    });
    const userIds = users.map((u) => u.id);
    const [follows, requests] = userIds.length
      ? await Promise.all([
          this.prisma.follow.findMany({
            where: { followerId: currentUserId, followingId: { in: userIds } },
            select: { followingId: true },
          }),
          this.prisma.followRequest.findMany({
            where: { requesterId: currentUserId, targetId: { in: userIds } },
            select: { targetId: true },
          }),
        ])
      : [[], []];
    const followingSet = new Set(follows.map((f) => f.followingId));
    const requestedSet = new Set(requests.map((r) => r.targetId));
    return {
      users: users.map((u) => ({
        ...u,
        profile:
          u.profile?.visibility === 'PRIVATE' && !followingSet.has(u.id)
            ? { ...u.profile, bio: null }
            : u.profile,
        isFollowing: followingSet.has(u.id),
        isRequested: requestedSet.has(u.id),
      })),
    };
  }

  async suggestions(currentUserId: string, take = 5) {
    // Recommend users the current user does not already follow.
    const [following, blocked] = await Promise.all([
      this.prisma.follow.findMany({
        where: { followerId: currentUserId },
        select: { followingId: true },
      }),
      this.blockedIds(currentUserId),
    ]);
    const excluded = [currentUserId, ...following.map((f) => f.followingId), ...blocked];

    const users = await this.prisma.user.findMany({
      where: { id: { notIn: excluded } },
      select: USER_CARD_SELECT,
      take,
      orderBy: [{ followers: { _count: 'desc' } }, { createdAt: 'desc' }],
    });
    const userIds = users.map((u) => u.id);
    const requests = userIds.length
      ? await this.prisma.followRequest.findMany({
          where: { requesterId: currentUserId, targetId: { in: userIds } },
          select: { targetId: true },
        })
      : [];
    const requestedSet = new Set(requests.map((r) => r.targetId));
    return {
      users: users.map((u) => ({
        ...u,
        profile: u.profile?.visibility === 'PRIVATE' ? { ...u.profile, bio: null } : u.profile,
        isFollowing: false,
        isRequested: requestedSet.has(u.id),
      })),
    };
  }

  async toggleFollow(followerId: string, username: string) {
    const target = await this.prisma.user.findUnique({
      where: { username: username.toLowerCase() },
      select: { id: true, role: true, profile: { select: { visibility: true } } },
    });
    if (!target) {
      throw new NotFoundException('User not found');
    }
    if (target.id === followerId) {
      throw new BadRequestException('You cannot follow yourself');
    }

    const blocked = await this.prisma.block.findFirst({
      where: {
        OR: [
          { blockerId: followerId, blockedId: target.id },
          { blockerId: target.id, blockedId: followerId },
        ],
      },
      select: { id: true },
    });
    if (blocked) {
      throw new ForbiddenException('You cannot follow this user');
    }

    const existing = await this.prisma.follow.findUnique({
      where: { followerId_followingId: { followerId, followingId: target.id } },
    });

    if (existing) {
      await this.prisma.follow.deleteMany({
        where: { followerId, followingId: target.id },
      });
      await this.notifications.removeWhere({
        userId: target.id,
        actorId: followerId,
        type: 'FOLLOW',
        entityId: followerId,
      });
      return { following: false, requested: false };
    }

    const pendingRequest = await this.prisma.followRequest.findUnique({
      where: { requesterId_targetId: { requesterId: followerId, targetId: target.id } },
    });
    if (pendingRequest) {
      await this.prisma.followRequest.delete({ where: { id: pendingRequest.id } });
      await this.notifications.removeWhere({
        userId: target.id,
        actorId: followerId,
        type: 'FOLLOW_REQUEST',
        entityId: followerId,
      });
      return { following: false, requested: false };
    }

    const isCompany = target.role === 'COMPANY';
    if (target.profile?.visibility === 'PRIVATE' && !isCompany) {
      await this.prisma.followRequest.create({
        data: { requesterId: followerId, targetId: target.id },
      });
      await this.notifications.create(target.id, {
        type: 'FOLLOW_REQUEST',
        actorId: followerId,
        message: 'requested to follow you',
        entityId: followerId,
      });
      return { following: false, requested: true };
    }

    await this.prisma.follow.upsert({
      where: { followerId_followingId: { followerId, followingId: target.id } },
      update: {},
      create: { followerId, followingId: target.id },
    });
    await this.notifications.create(target.id, {
      type: 'FOLLOW',
      actorId: followerId,
      message: 'started following you',
      entityId: followerId,
    });
    return { following: true, requested: false };
  }

  async followRequests(userId: string) {
    const rows = await this.prisma.followRequest.findMany({
      where: { targetId: userId },
      orderBy: { createdAt: 'desc' },
      include: { requester: { select: USER_CARD_SELECT } },
    });
    return {
      requests: rows.map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        user: r.requester,
      })),
    };
  }

  private async assertNoBlock(a: string, b: string) {
    const block = await this.prisma.block.findFirst({
      where: {
        OR: [
          { blockerId: a, blockedId: b },
          { blockerId: b, blockedId: a },
        ],
      },
      select: { id: true },
    });
    if (block) throw new ForbiddenException('You can no longer interact with this user');
  }

  async acceptFollowRequest(userId: string, requestId: string) {
    const request = await this.prisma.followRequest.findUnique({
      where: { id: requestId },
    });
    if (!request || request.targetId !== userId) {
      throw new NotFoundException('Follow request not found');
    }
    await this.assertNoBlock(userId, request.requesterId);
    await this.prisma.$transaction([
      this.prisma.follow.upsert({
        where: {
          followerId_followingId: {
            followerId: request.requesterId,
            followingId: request.targetId,
          },
        },
        update: {},
        create: { followerId: request.requesterId, followingId: request.targetId },
      }),
      this.prisma.followRequest.delete({ where: { id: request.id } }),
    ]);
    await this.notifications.removeWhere({
      userId: request.targetId,
      actorId: request.requesterId,
      type: 'FOLLOW_REQUEST',
      entityId: request.requesterId,
    });
    await this.notifications.create(request.requesterId, {
      type: 'FOLLOW_ACCEPTED',
      actorId: userId,
      message: 'accepted your follow request',
      entityId: userId,
    });
    return { success: true };
  }

  async rejectFollowRequest(userId: string, requestId: string) {
    const request = await this.prisma.followRequest.findUnique({
      where: { id: requestId },
    });
    if (!request || request.targetId !== userId) {
      throw new NotFoundException('Follow request not found');
    }
    await this.assertNoBlock(userId, request.requesterId);
    await this.prisma.followRequest.delete({ where: { id: request.id } });
    await this.notifications.removeWhere({
      userId: request.targetId,
      actorId: request.requesterId,
      type: 'FOLLOW_REQUEST',
      entityId: request.requesterId,
    });
    return { success: true };
  }

  async block(userId: string, username: string) {
    const target = await this.prisma.user.findUnique({
      where: { username: username.toLowerCase() },
      select: { id: true },
    });
    if (!target) throw new NotFoundException('User not found');
    if (target.id === userId) throw new BadRequestException('You cannot block yourself');

    await this.prisma.$transaction([
      this.prisma.block.upsert({
        where: { blockerId_blockedId: { blockerId: userId, blockedId: target.id } },
        update: {},
        create: { blockerId: userId, blockedId: target.id },
      }),
      this.prisma.follow.deleteMany({
        where: {
          OR: [
            { followerId: userId, followingId: target.id },
            { followerId: target.id, followingId: userId },
          ],
        },
      }),
      this.prisma.followRequest.deleteMany({
        where: {
          OR: [
            { requesterId: userId, targetId: target.id },
            { requesterId: target.id, targetId: userId },
          ],
        },
      }),
    ]);

    await this.notifications.removeWhere({
      OR: [
        { userId, actorId: target.id },
        { userId: target.id, actorId: userId },
      ],
    });

    return { blocked: true };
  }

  async unblock(userId: string, username: string) {
    const target = await this.prisma.user.findUnique({
      where: { username: username.toLowerCase() },
      select: { id: true },
    });
    if (!target) throw new NotFoundException('User not found');
    await this.prisma.block.deleteMany({
      where: { blockerId: userId, blockedId: target.id },
    });
    return { blocked: false };
  }

  async listBlocked(userId: string) {
    const rows = await this.prisma.block.findMany({
      where: { blockerId: userId },
      orderBy: { createdAt: 'desc' },
      include: { blocked: { select: USER_CARD_SELECT } },
    });
    return { users: rows.map((r) => r.blocked) };
  }

  async reportUser(userId: string, username: string, reason: string, details?: string) {
    const target = await this.prisma.user.findUnique({
      where: { username: username.toLowerCase() },
      select: { id: true },
    });
    if (!target) throw new NotFoundException('User not found');
    if (target.id === userId) throw new BadRequestException('You cannot report yourself');
    await this.prisma.report.create({
      data: {
        reporterId: userId,
        targetType: 'USER',
        targetId: target.id,
        reason,
        details,
      },
    });
    return { success: true };
  }

  async deleteAccount(userId: string, password?: string, confirmUsername?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true, username: true },
    });
    if (!user) throw new NotFoundException('User not found');
    if (isPasswordCredential(user.passwordHash)) {
      const valid = password ? await verifyPassword(password, user.passwordHash) : false;
      if (!valid) throw new UnauthorizedException('Incorrect password');
    } else if ((confirmUsername ?? '').trim().toLowerCase() !== user.username) {
      throw new UnauthorizedException('Type your username to confirm deletion');
    }

    const [posts, jobs, messages] = await Promise.all([
      this.prisma.post.findMany({ where: { authorId: userId }, select: { id: true } }),
      this.prisma.job.findMany({ where: { companyId: userId }, select: { id: true } }),
      this.prisma.message.findMany({ where: { senderId: userId }, select: { id: true } }),
    ]);
    const entityIds = [
      ...posts.map((post) => post.id),
      ...jobs.map((job) => job.id),
      ...messages.map((message) => message.id),
    ];
    await this.notifications.removeWhere({
      OR: [
        { actorId: userId },
        ...(entityIds.length ? [{ entityId: { in: entityIds } }] : []),
      ],
    });

    await this.prisma.user.delete({ where: { id: userId } });
    return { success: true };
  }

  async followers(username: string, currentUserId: string) {
    const user = await this.prisma.user.findUnique({
      where: { username: username.toLowerCase() },
      select: { id: true },
    });
    if (!user) throw new NotFoundException('User not found');
    if (user.id !== currentUserId) {
      throw new ForbiddenException('You can only view your own followers');
    }

    const rows = await this.prisma.follow.findMany({
      where: { followingId: user.id },
      include: { follower: { select: USER_CARD_SELECT } },
      orderBy: { createdAt: 'desc' },
    });
    const following = await this.prisma.follow.findMany({
      where: {
        followerId: currentUserId,
        followingId: { in: rows.map((r) => r.follower.id) },
      },
      select: { followingId: true },
    });
    const followingIds = new Set(following.map((f) => f.followingId));
    return {
      users: rows.map((r) => ({ ...r.follower, isFollowing: followingIds.has(r.follower.id) })),
    };
  }

  async following(username: string, currentUserId: string) {
    const user = await this.prisma.user.findUnique({
      where: { username: username.toLowerCase() },
      select: { id: true },
    });
    if (!user) throw new NotFoundException('User not found');
    if (user.id !== currentUserId) {
      throw new ForbiddenException('You can only view your own following list');
    }

    const rows = await this.prisma.follow.findMany({
      where: { followerId: user.id },
      include: { following: { select: USER_CARD_SELECT } },
      orderBy: { createdAt: 'desc' },
    });
    return {
      users: rows.map((r) => ({ ...r.following, isFollowing: true })),
    };
  }

  private assertDates(start?: string, end?: string) {
    if (start && end && new Date(end) < new Date(start)) {
      throw new BadRequestException('End date cannot be before start date');
    }
  }
}
