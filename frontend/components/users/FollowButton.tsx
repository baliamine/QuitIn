'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { usersService } from '@/lib/services';

type FollowState = { following: boolean; requested: boolean };

export function FollowButton({
  username,
  initialFollowing,
  initialRequested = false,
  size = 'sm',
  followLabel = 'Follow',
  followingLabel = 'Following',
  onChange,
}: {
  username: string;
  initialFollowing: boolean;
  initialRequested?: boolean;
  size?: 'sm' | 'md';
  followLabel?: string;
  followingLabel?: string;
  onChange?: (state: FollowState) => void;
}) {
  const toast = useToast();
  const [state, setState] = useState<FollowState>({
    following: initialFollowing,
    requested: initialRequested,
  });
  const [loading, setLoading] = useState(false);
  const prevInitial = useRef<FollowState>({ following: initialFollowing, requested: initialRequested });
  const inFlight = useRef(false);

  useEffect(() => {
    const prev = prevInitial.current;
    if (prev.following !== initialFollowing || prev.requested !== initialRequested) {
      prevInitial.current = { following: initialFollowing, requested: initialRequested };
      if (!inFlight.current) setState({ following: initialFollowing, requested: initialRequested });
    }
  }, [initialFollowing, initialRequested]);

  async function toggle() {
    if (inFlight.current) return;
    inFlight.current = true;
    const previous = state;
    const optimistic: FollowState = previous.following || previous.requested
      ? { following: false, requested: false }
      : previous; // don't guess follow vs requested for private profiles
    if (optimistic !== previous) {
      setState(optimistic);
      onChange?.(optimistic);
    }
    setLoading(true);
    try {
      const res = await usersService.follow(username);
      const next: FollowState = { following: !!res.following, requested: !!res.requested };
      setState(next);
      prevInitial.current = next;
      if (next.following !== optimistic.following || next.requested !== optimistic.requested) {
        onChange?.(next);
      }
    } catch (error) {
      setState(previous);
      prevInitial.current = previous;
      if (previous.following !== optimistic.following || previous.requested !== optimistic.requested) {
        onChange?.(previous);
      }
      toast.error(error instanceof Error ? error.message : 'Could not update follow');
    } finally {
      setLoading(false);
      inFlight.current = false;
    }
  }

  const label = state.following ? followingLabel : state.requested ? 'Requested' : followLabel;
  return (
    <Button
      variant={state.following || state.requested ? 'secondary' : 'primary'}
      size={size}
      loading={loading}
      disabled={loading}
      aria-pressed={state.following}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void toggle();
      }}
    >
      {label}
    </Button>
  );
}
