'use client';

import { Flame, Zap } from 'lucide-react';
import { cn } from '@crazycase/ui/lib/cn';

interface Props {
  phase: 'betting' | 'reveal' | 'settled';
  lavaCount: number | null;
  multiplier: number;
  streak: number;
  secondsLeft: number;
}

export function LavaSidePanel({ phase, lavaCount, multiplier, streak, secondsLeft }: Props) {
  const phaseLabel =
    phase === 'betting' ? 'Bahis fazı' : phase === 'reveal' ? 'Açılış' : 'Sonuç';

  return (
    <div className="grid h-full grid-cols-3 gap-2 sm:grid-cols-1 sm:gap-3">
      {/* Countdown */}
      <div
        className={cn(
          'flex flex-col items-center justify-center rounded-2xl border px-2 py-3',
          phase === 'betting'
            ? 'border-[var(--color-border-default)] bg-[var(--color-surface-tertiary)]'
            : 'border-[var(--color-lava-soft)] bg-[var(--color-lava-soft)]',
        )}
      >
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-label-tertiary)]">
          {phaseLabel}
        </span>
        <span
          className={cn(
            'text-3xl font-bold leading-none sm:text-4xl',
            phase === 'betting' && secondsLeft <= 3 && 'animate-lava-pulse text-[var(--color-lava)]',
            phase === 'betting' && secondsLeft > 3 && 'text-[var(--color-label-primary)]',
            phase !== 'betting' && 'text-[var(--color-lava)]',
          )}
        >
          {secondsLeft}
          <span className="text-base font-medium text-[var(--color-label-tertiary)]">s</span>
        </span>
      </div>

      {/* Lava count — single line, red */}
      <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--color-lava-soft)] bg-[var(--color-lava-soft)] px-2 py-3">
        <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-lava)]">
          <Flame className="h-3 w-3" />
          Alev
        </div>
        <div className="flex items-baseline gap-0.5">
          <span className="text-3xl font-bold leading-none text-[var(--color-lava)] sm:text-4xl">
            {lavaCount && lavaCount > 0 ? lavaCount : '?'}
          </span>
          <span className="text-sm font-medium text-[var(--color-lava)]/70">/8</span>
        </div>
      </div>

      {/* Multiplier */}
      <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--color-win-soft)] bg-[var(--color-win-soft)] px-2 py-3">
        <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-win)]">
          <Zap className="h-3 w-3" />
          Oran
        </div>
        <span className="text-2xl font-bold leading-none text-[var(--color-win)] sm:text-3xl">
          {multiplier > 0 ? `${multiplier.toFixed(2)}×` : '?'}
        </span>
        {streak > 0 && (
          <span className="mt-0.5 rounded-full bg-[var(--color-win)] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
            +{streak * 5}%
          </span>
        )}
      </div>
    </div>
  );
}
