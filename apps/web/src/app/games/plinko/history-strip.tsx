'use client';

import { useEffect, useRef } from 'react';
import { plinkoTier } from '@crazycase/game-plinko';
import { cn } from '@crazycase/ui/lib/cn';
import type { PlinkoRoundStat } from '@/lib/plinko-stats';

const TIER_COLOR: Record<ReturnType<typeof plinkoTier>, string> = {
  red: 'var(--color-system-red)',
  orange: 'var(--color-system-orange)',
  yellow: 'var(--color-system-yellow)',
  green: 'var(--color-system-green)',
  blue: 'var(--color-accent)',
};

interface Props {
  rounds: PlinkoRoundStat[];
  onSelect: (round: PlinkoRoundStat) => void;
}

export function HistoryStrip({ rounds, onSelect }: Props) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current === null) return;
    scrollRef.current.scrollTo({ left: 0, behavior: 'smooth' });
  }, [rounds.length]);

  if (rounds.length === 0) {
    return (
      <div className="flex h-10 items-center px-2 text-[11px] uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        Henüz round yok
      </div>
    );
  }

  return (
    <div
      ref={scrollRef}
      className="flex h-10 items-center gap-1.5 overflow-x-auto"
      style={{ scrollbarWidth: 'none' }}
    >
      {rounds.map((round) => (
        <Pill key={round.roundId} round={round} onClick={() => onSelect(round)} />
      ))}
    </div>
  );
}

function Pill({ round, onClick }: { round: PlinkoRoundStat; onClick: () => void }) {
  const color = TIER_COLOR[plinkoTier(round.multiplier)];
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex h-8 shrink-0 items-center rounded-[--radius-sm] px-2.5 text-[12px] font-semibold tabular-nums transition',
        'cursor-pointer hover:scale-[1.05]',
      )}
      style={{
        backgroundColor: `${color}1f`,
        color,
        boxShadow: `inset 0 0 0 1px ${color}33`,
      }}
      title="Round detayını aç"
    >
      {round.multiplier.toFixed(2)}×
    </button>
  );
}
