'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@crazycase/ui/lib/cn';

export interface HistoryStripItem {
  roundId: string;
  multiplier: number;
  busted: boolean;
}

interface Props {
  rounds: HistoryStripItem[];
}

export function HistoryStrip({ rounds }: Props) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current === null) return;
    scrollRef.current.scrollTo({ left: 0, behavior: 'smooth' });
  }, [rounds.length]);

  if (rounds.length === 0) {
    return (
      <div className="flex h-9 items-center px-2 text-[11px] uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        Henüz round yok
      </div>
    );
  }

  return (
    <div
      ref={scrollRef}
      className="scrollbar-thin flex h-9 items-center gap-1.5 overflow-x-auto"
      style={{ scrollbarWidth: 'none' }}
    >
      {rounds.map((round) => (
        <Pill key={round.roundId} multiplier={round.multiplier} busted={round.busted} />
      ))}
    </div>
  );
}

function Pill({ multiplier, busted }: { multiplier: number; busted: boolean }) {
  const tier = multiplierTier(multiplier);
  return (
    <div
      className={cn(
        'flex h-8 shrink-0 items-center rounded-[--radius-sm] px-2.5 text-[12px] font-semibold tabular-nums',
        busted ? 'opacity-90' : 'opacity-100',
      )}
      style={{
        backgroundColor: `${tier.color}1f`,
        color: tier.color,
        boxShadow: `inset 0 0 0 1px ${tier.color}33`,
      }}
    >
      {multiplier.toFixed(2)}×
    </div>
  );
}

function multiplierTier(m: number): { color: string } {
  if (m < 1.5) return { color: 'var(--color-system-red)' };
  if (m < 2) return { color: 'var(--color-system-orange)' };
  if (m < 5) return { color: 'var(--color-system-yellow)' };
  if (m < 10) return { color: 'var(--color-system-green)' };
  return { color: 'var(--color-accent)' };
}
