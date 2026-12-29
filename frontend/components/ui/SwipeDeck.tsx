'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocale } from '@/components/i18n/LocaleProvider';
import { cn } from '@/lib/utils';

export type SwipeDirection = 'left' | 'right' | 'up';
export type SwipeResult = 'stay' | void;

interface SwipeDeckProps<T> {
  items: T[];
  itemKey: (item: T) => string;
  renderCard: (item: T) => ReactNode;
  onSwipe: (item: T, direction: SwipeDirection) => Promise<SwipeResult> | SwipeResult;
  labels: { left: string; right: string; up: string };
  empty: ReactNode;
  tall?: boolean;
}

function damp(value: number) {
  const cap = 150;
  const distance = Math.abs(value);
  if (distance <= cap) return value;
  return Math.sign(value) * (cap + (distance - cap) * 0.28);
}

/**
 * A card stack you can drag in any direction. A short drag springs back.
 * Only a committed flick, arrow key, or button runs the action.
 */
export function SwipeDeck<T>({ items, itemKey, renderCard, onSwipe, labels, empty, tall }: SwipeDeckProps<T>) {
  const { t } = useLocale();
  const top = items[0];
  const topKey = top ? itemKey(top) : '';
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [exit, setExit] = useState<{ id: string; x: number; y: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;

  const activeExit = exit && exit.id === topKey ? exit : null;

  useEffect(() => {
    if (exit && exit.id !== topKey) setExit(null);
  }, [exit, topKey]);

  async function commit(direction: SwipeDirection) {
    if (!top || busy) return;
    const current = dragRef.current;
    const vector =
      direction === 'right'
        ? { x: 460, y: current.y * 0.4 }
        : direction === 'left'
          ? { x: -460, y: current.y * 0.4 }
          : { x: current.x * 0.15, y: -86 };
    setDragging(false);
    setExit({ id: topKey, ...vector });
    setBusy(true);
    try {
      const result = await onSwipe(top, direction);
      if (result === 'stay' || direction === 'up') setExit(null);
    } catch {
      setExit(null);
    } finally {
      setDrag({ x: 0, y: 0 });
      setBusy(false);
    }
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || busy || !top) return;
    start.current = { x: event.clientX, y: event.clientY };
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!start.current || !dragging) return;
    setDrag({
      x: damp(event.clientX - start.current.x),
      y: damp(event.clientY - start.current.y),
    });
  }

  function onPointerUp() {
    if (!start.current) return;
    const { x, y } = dragRef.current;
    start.current = null;
    setDragging(false);
    const upward = y < -78 && Math.abs(y) > Math.abs(x) * 0.85;
    if (upward) {
      void commit('up');
      return;
    }
    if (x > 96) {
      void commit('right');
      return;
    }
    if (x < -96) {
      void commit('left');
      return;
    }
    setDrag({ x: 0, y: 0 });
  }

  if (!top) return <>{empty}</>;

  const x = dragging ? drag.x : activeExit ? activeExit.x : 0;
  const y = dragging ? drag.y : activeExit ? activeExit.y : 0;
  const rightAmount = Math.min(1, Math.max(0, x / 96));
  const leftAmount = Math.min(1, Math.max(0, -x / 96));
  const upAmount = Math.min(1, Math.max(0, -y / 78));

  return (
    <div
      className="outline-none"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          void commit('left');
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          void commit('right');
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          void commit('up');
        }
      }}
    >
      <div className={`relative mx-auto w-full ${tall ? 'h-[460px] max-w-lg sm:h-[500px]' : 'h-[320px] max-w-md sm:h-[360px]'}`}>
        {items.slice(1, 3).reverse().map((item, index, list) => {
          const depth = list.length - index;
          return (
            <div
              key={itemKey(item)}
              aria-hidden
              className={`absolute inset-x-3 top-0 rounded-3xl border border-border bg-surface shadow-[var(--shadow)] ${
                tall ? 'h-[410px] sm:h-[450px]' : 'h-[280px] sm:h-[320px]'
              }`}
              style={{
                transform: `translateY(${depth * 12}px) scale(${activeExit ? 1 - (depth - 1) * 0.04 : 1 - depth * 0.04})`,
                opacity: 1 - depth * 0.08,
                transition: 'transform 280ms cubic-bezier(.2,.8,.2,1)',
              }}
            />
          );
        })}

        <div
          className={cn(
            `absolute inset-x-0 top-0 cursor-grab touch-none rounded-3xl border border-border bg-surface shadow-[var(--shadow)] active:cursor-grabbing ${
              tall ? 'h-[410px] sm:h-[450px]' : 'h-[280px] sm:h-[320px]'
            }`,
            busy && 'pointer-events-none',
          )}
          style={{
            transform: `translate3d(${x}px, ${y}px, 0) rotate(${x / 22}deg)`,
            transition: dragging ? 'none' : 'transform 320ms cubic-bezier(.2,.8,.2,1)',
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <Stamp label={labels.right} tone="mint" amount={rightAmount} rotate={-12} className="left-4 top-4" />
          <Stamp label={labels.left} tone="blush" amount={leftAmount} rotate={12} className="right-4 top-4" />
          <Stamp label={labels.up} tone="sky" amount={upAmount} rotate={0} shift className="left-1/2 top-4" />
          <div className="h-full overflow-hidden rounded-3xl p-5">{renderCard(top)}</div>
        </div>
      </div>

      <div className={`mx-auto mt-2 flex items-center justify-center gap-3 ${tall ? 'max-w-lg' : 'max-w-md'}`}>
        <DeckButton label={labels.left} disabled={busy} onClick={() => void commit('left')} tone="blush">
          <path d="M7 7l10 10M17 7 7 17" strokeLinecap="round" />
        </DeckButton>
        <DeckButton label={labels.up} disabled={busy} onClick={() => void commit('up')} tone="sky">
          <path d="M12 17V7M7 11l5-5 5 5" strokeLinecap="round" strokeLinejoin="round" />
        </DeckButton>
        <DeckButton label={labels.right} disabled={busy} onClick={() => void commit('right')} tone="mint">
          <path d="m6 12 4 4 8-8" strokeLinecap="round" strokeLinejoin="round" />
        </DeckButton>
      </div>
      <p className="mt-3 text-center text-xs text-subtle">
        {t.swipe.deckHint}
      </p>
    </div>
  );
}

function Stamp({
  label,
  amount,
  tone,
  rotate,
  shift,
  className,
}: {
  label: string;
  amount: number;
  tone: 'mint' | 'blush' | 'sky';
  rotate: number;
  shift?: boolean;
  className?: string;
}) {
  const color =
    tone === 'mint'
      ? 'border-[var(--mint-fg)] text-[var(--mint-fg)]'
      : tone === 'blush'
        ? 'border-[var(--blush-fg)] text-[var(--blush-fg)]'
        : 'border-[var(--blue-fg)] text-[var(--blue-fg)]';
  return (
    <span
      className={cn(
        'pointer-events-none absolute z-10 rounded-lg border-2 px-2 py-0.5 text-xs font-bold uppercase tracking-wide',
        color,
        className,
      )}
      style={{
        opacity: amount,
        transform: `${shift ? 'translateX(-50%) ' : ''}scale(${0.85 + amount * 0.15}) rotate(${rotate}deg)`,
      }}
    >
      {label}
    </span>
  );
}

function DeckButton({
  label,
  tone,
  disabled,
  onClick,
  children,
}: {
  label: string;
  tone: 'mint' | 'blush' | 'sky';
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const color =
    tone === 'mint'
      ? 'text-[var(--mint-fg)] hover:bg-[var(--mint-bg)]'
      : tone === 'blush'
        ? 'text-[var(--blush-fg)] hover:bg-[var(--blush-bg)]'
        : 'text-[var(--blue-fg)] hover:bg-[var(--blue-bg)]';
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex h-12 w-12 items-center justify-center rounded-full border border-border bg-surface shadow-sm transition-transform hover:-translate-y-0.5 disabled:opacity-50',
        color,
      )}
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8}>
        {children}
      </svg>
    </button>
  );
}
