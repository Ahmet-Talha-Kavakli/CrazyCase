'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@crazycase/ui/lib/cn';
import type { SlotRoundStat } from '@/lib/slot-stats';

/**
 * Recent spin pills — most-recent first, horizontally scrolling. Click on a
 * pill opens the full round-detail modal for that spin.
 *
 * Colour grammar lines up with the multiplier tier system used elsewhere:
 *   - red    : zero multiplier   (loss)
 *   - orange : 0 < m < 1         (sub-stake recovery, shouldn't happen with our table but kept for safety)
 *   - yellow : 1 ≤ m < 5
 *   - green  : 5 ≤ m < 50
 *   - blue   : 50 ≤ m            (jackpot tier)
 */

type Tier = 'red' | 'orange' | 'yellow' | 'green' | 'blue';
const TIER_COLOR: Record<Tier, string> = {
  red: 'var(--color-system-red)',
  orange: 'var(--color-system-orange)',
  yellow: 'var(--color-system-yellow)',
  green: 'var(--color-system-green)',
  blue: 'var(--color-accent)',
};

export function slotTier(multiplier: number): Tier {
  if (multiplier <= 0) return 'red';
  if (multiplier < 1) return 'orange';
  if (multiplier < 5) return 'yellow';
  if (multiplier < 50) return 'green';
  return 'blue';
}

interface Props {
  rounds: SlotRoundStat[];
  onSelect: (round: SlotRoundStat) => void;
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
        Henüz spin yok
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

function Pill({ round, onClick }: { round: SlotRoundStat; onClick: () => void }) {
  const color = TIER_COLOR[slotTier(round.multiplier)];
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
      title="Spin detayını aç"
    >
      {round.multiplier === 0 ? '0×' : `${round.multiplier.toLocaleString('en-US')}×`}
    </button>
  );
}
