'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@crazycase/ui/lib/cn';
import type { TowerRoundStat } from '@/lib/tower-stats';

interface Props {
  rounds: TowerRoundStat[];
  onSelect: (round: TowerRoundStat) => void;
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

function Pill({ round, onClick }: { round: TowerRoundStat; onClick: () => void }) {
  const color = round.busted ? 'var(--color-system-red)' : multiplierTier(round.multiplier);
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex h-8 shrink-0 items-center gap-1 rounded-[--radius-sm] px-2.5 text-[12px] font-semibold tabular-nums transition',
        'cursor-pointer hover:scale-[1.05]',
      )}
      style={{
        backgroundColor: `${color}1f`,
        color,
        boxShadow: `inset 0 0 0 1px ${color}33`,
      }}
      title="Round detayını aç"
    >
      {round.busted
        ? `Bust · L${round.level}`
        : `${round.multiplier.toFixed(2)}× · L${round.level}`}
    </button>
  );
}

function multiplierTier(m: number): string {
  if (m < 1.5) return 'var(--color-system-orange)';
  if (m < 2) return 'var(--color-system-yellow)';
  if (m < 5) return 'var(--color-system-green)';
  if (m < 10) return 'var(--color-accent)';
  return 'var(--color-accent)';
}
