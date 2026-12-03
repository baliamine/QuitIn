'use client';

import Link from 'next/link';
import { Avatar } from '@/components/ui/Avatar';
import { FollowButton } from './FollowButton';
import type { User } from '@/types';

export function UserCard({
  user,
  showFollow = true,
  currentUsername,
  followLabel,
  followingLabel,
  onFollowChange,
}: {
  user: User;
  showFollow?: boolean;
  currentUsername?: string;
  followLabel?: string;
  followingLabel?: string;
  onFollowChange?: (username: string, state: { following: boolean; requested: boolean }) => void;
}) {
  const name = user.profile?.company || user.profile?.headline || user.username;
  const description =
    user.role === 'COMPANY'
      ? user.profile?.industry || user.profile?.headline
      : user.profile?.headline;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-4 transition-colors hover:border-strong">
      <Link href={`/profile/${user.username}`} className="shrink-0">
        <Avatar src={user.profile?.avatarUrl} name={name} size="md" />
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={`/profile/${user.username}`} className="block">
          <p className="truncate text-sm font-semibold text-foreground hover:underline">
            {user.role === 'COMPANY' && user.profile?.company
              ? user.profile.company
              : `@${user.username}`}
          </p>
          {description && <p className="truncate text-xs text-muted">{description}</p>}
          {user.profile?.location && (
            <p className="truncate text-xs text-subtle">{user.profile.location}</p>
          )}
        </Link>
      </div>
      {showFollow && user.username !== currentUsername && (
        <FollowButton
          username={user.username}
          initialFollowing={!!user.isFollowing}
          initialRequested={!!user.isRequested}
          followLabel={followLabel}
          followingLabel={followingLabel}
          onChange={(state) => onFollowChange?.(user.username, state)}
        />
      )}
    </div>
  );
}
