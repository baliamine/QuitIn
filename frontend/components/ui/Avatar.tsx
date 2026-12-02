'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { cn, initials } from '@/lib/utils';
import { PROFILE_UPDATED_EVENT, type ProfileUpdatedEvent } from '@/lib/profileEvents';

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  /** Optional extra sizing, retained for existing callers. */
  alt?: string;
}

const sizes = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-lg',
  xl: 'h-24 w-24 text-3xl',
};

const pxSizes = { sm: 32, md: 40, lg: 56, xl: 96 };

function normalizedSource(source?: string | null) {
  return source?.split('#')[0].split('?')[0] ?? null;
}

function withCacheBusting(source: string, version: number) {
  if (!version) return source;
  const [beforeHash, hash] = source.split('#');
  const separator = beforeHash.includes('?') ? '&' : '?';
  return `${beforeHash}${separator}v=${version}${hash ? `#${hash}` : ''}`;
}

export function Avatar({ src, name, size = 'md', className, alt }: AvatarProps) {
  const dimension = pxSizes[size];
  const [failed, setFailed] = useState(false);
  const [override, setOverride] = useState<string | null | undefined>(undefined);
  const [cacheBust, setCacheBust] = useState(0);

  useEffect(() => {
    setFailed(false);
    setOverride(undefined);
  }, [src]);

  useEffect(() => {
    function onProfileUpdated(event: Event) {
      const detail = (event as CustomEvent<ProfileUpdatedEvent>).detail;
      if (!detail) return;
      // Prefer an explicit old -> new source match. New random upload URLs
      // normally make this sufficient; parents also refetch their data.
      if (
        detail.oldAvatarUrl != null &&
        normalizedSource(detail.oldAvatarUrl) === normalizedSource(src)
      ) {
        setOverride(detail.avatarUrl ?? null);
        setFailed(false);
        setCacheBust(Date.now());
      }
    }
    window.addEventListener(PROFILE_UPDATED_EVENT, onProfileUpdated);
    return () => window.removeEventListener(PROFILE_UPDATED_EVENT, onProfileUpdated);
  }, [src]);

  const effectiveSource = override === undefined ? src : override;
  const imageSource = useMemo(
    () => (effectiveSource ? withCacheBusting(effectiveSource, cacheBust) : null),
    [effectiveSource, cacheBust],
  );

  if (imageSource && !failed) {
    return (
      <Image
        key={imageSource}
        src={imageSource}
        alt={alt ?? name}
        width={dimension}
        height={dimension}
        className={cn('shrink-0 rounded-full object-cover', sizes[size], className)}
        unoptimized
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={alt ?? name}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-elevated font-semibold text-muted ring-1 ring-border',
        sizes[size],
        className,
      )}
    >
      {initials(name) || '?'}
    </div>
  );
}
