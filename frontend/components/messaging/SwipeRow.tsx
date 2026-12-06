'use client';

import { useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface SwipeActionsProps {
  leading: { label: string; onTrigger: () => void };
  trailing: { label: string; onTrigger: () => void };
  moverClassName?: string;
  children: ReactNode;
}

/** Horizontal swipe on a list row. A short drag snaps back; a full drag runs the action. */
export function SwipeActions({ leading, trailing, moverClassName, children }: SwipeActionsProps) {
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; y: number; locked: 'x' | 'y' | null } | null>(null);
  const dragged = useRef(false);
  const xRef = useRef(0);

  function setOffset(next: number) {
    const clamped = Math.max(-112, Math.min(112, next));
    xRef.current = clamped;
    setX(clamped);
  }

  function finish(trigger: boolean) {
    const offset = xRef.current;
    setDragging(false);
    setOffset(0);
    if (!trigger) return;
    if (offset <= -72) trailing.onTrigger();
    else if (offset >= 72) leading.onTrigger();
  }

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 flex text-[11px] font-semibold">
        <div className="flex w-24 items-center justify-center bg-[var(--blue-bg)] text-[var(--blue-fg)]">
          {leading.label}
        </div>
        <div className="flex-1" />
        <div className="flex w-24 items-center justify-center bg-[var(--peach-bg)] text-[var(--peach-fg)]">
          {trailing.label}
        </div>
      </div>
      <div
        className={cn('relative', moverClassName)}
        style={{
          transform: `translate3d(${x}px, 0, 0)`,
          transition: dragging ? 'none' : 'transform 280ms cubic-bezier(.2,.8,.2,1)',
        }}
        onClickCapture={(event) => {
          if (!dragged.current) return;
          event.preventDefault();
          event.stopPropagation();
          dragged.current = false;
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          if ((event.target as HTMLElement).closest('[data-no-swipe]')) return;
          start.current = { x: event.clientX, y: event.clientY, locked: null };
          dragged.current = false;
        }}
        onPointerMove={(event) => {
          if (!start.current) return;
          const dx = event.clientX - start.current.x;
          const dy = event.clientY - start.current.y;
          if (!start.current.locked) {
            if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
            start.current.locked = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
            if (start.current.locked === 'y') {
              start.current = null;
              return;
            }
            event.currentTarget.setPointerCapture(event.pointerId);
            setDragging(true);
          }
          if (start.current.locked !== 'x') return;
          if (Math.abs(dx) > 8) dragged.current = true;
          setOffset(dx);
        }}
        onPointerUp={() => {
          if (!start.current) return;
          const shouldTrigger = start.current.locked === 'x';
          start.current = null;
          finish(shouldTrigger);
        }}
        onPointerCancel={() => {
          start.current = null;
          finish(false);
        }}
      >
        {children}
      </div>
    </div>
  );
}

interface SwipeToReplyProps {
  side: 'left' | 'right';
  disabled?: boolean;
  onReply: () => void;
  children: ReactNode;
}

/** Drag a bubble toward the reply glyph. Letting go early puts the bubble back. */
export function SwipeToReply({ side, disabled, onReply, children }: SwipeToReplyProps) {
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; y: number; locked: 'x' | 'y' | null } | null>(null);
  const xRef = useRef(0);

  function offsetFor(dx: number) {
    const directed = side === 'right' ? Math.max(0, dx) : Math.min(0, dx);
    const raw = Math.abs(directed);
    const capped = raw > 72 ? 72 + (raw - 72) * 0.25 : raw;
    return side === 'right' ? capped : -capped;
  }

  return (
    <div className="relative inline-block max-w-full">
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-elevated text-xs text-accent',
          side === 'right' ? 'left-0 -translate-x-9' : 'right-0 translate-x-9',
        )}
        style={{ opacity: Math.min(1, Math.abs(x) / 56) }}
      >
        ↩
      </span>
      <div
        className={cn(disabled ? '' : 'touch-pan-y')}
        style={{
          transform: `translate3d(${x}px, 0, 0)`,
          transition: dragging ? 'none' : 'transform 280ms cubic-bezier(.2,.8,.2,1)',
        }}
        onPointerDown={(event) => {
          if (disabled || event.button !== 0) return;
          start.current = { x: event.clientX, y: event.clientY, locked: null };
        }}
        onPointerMove={(event) => {
          if (!start.current) return;
          const dx = event.clientX - start.current.x;
          const dy = event.clientY - start.current.y;
          if (!start.current.locked) {
            if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
            start.current.locked = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
            if (start.current.locked === 'y') {
              start.current = null;
              return;
            }
            event.currentTarget.setPointerCapture(event.pointerId);
            setDragging(true);
          }
          if (start.current.locked !== 'x') return;
          const next = offsetFor(dx);
          xRef.current = next;
          setX(next);
        }}
        onPointerUp={() => {
          if (!start.current && !dragging) return;
          const committed = Math.abs(xRef.current) >= 56;
          start.current = null;
          setDragging(false);
          xRef.current = 0;
          setX(0);
          if (committed) onReply();
        }}
        onPointerCancel={() => {
          start.current = null;
          setDragging(false);
          xRef.current = 0;
          setX(0);
        }}
      >
        {children}
      </div>
    </div>
  );
}
