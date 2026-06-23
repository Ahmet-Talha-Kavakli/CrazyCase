'use client';

import { Heart } from 'lucide-react';
import { cn } from '@crazycase/ui/lib/cn';

interface Props {
  livesRemaining: number;
  streakActive: boolean;
}

export function LavaTopBar({ livesRemaining, streakActive }: Props) {
  const clampedLives = Math.max(0, Math.min(3, livesRemaining));
  const statusText =
    clampedLives === 0
      ? 'Sonraki round oto bahis'
      : streakActive
        ? `${clampedLives} can`
        : 'Hazır';

  return (
    <div className="flex justify-center">
      <div className="inline-flex items-center gap-3 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-surface-primary)] px-4 py-2 shadow-sm">
        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--color-lava-soft)] text-[var(--color-lava)]">
          <Heart className="h-3.5 w-3.5 fill-current" />
        </div>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-label-tertiary)]">
          Can
        </span>
        <div className="flex gap-0.5">
          {Array.from({ length: 3 }).map((_, i) => (
            <Heart
              key={i}
              className={cn(
                'h-3.5 w-3.5',
                i < clampedLives
                  ? 'fill-[var(--color-lava)] text-[var(--color-lava)]'
                  : 'fill-transparent text-[var(--color-label-quaternary)]',
              )}
              strokeWidth={2}
            />
          ))}
        </div>
        <span className="text-xs font-semibold text-[var(--color-label-primary)]">
          {statusText}
        </span>
      </div>
    </div>
  );
}
