'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@crazycase/ui/lib/cn';
import { rarityColor, rarityLabel } from '@/lib/format';
import type { ContractsRoundStat } from '@/lib/contracts-stats';

interface Props {
  rounds: ContractsRoundStat[];
  onSelect: (round: ContractsRoundStat) => void;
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
        Henüz sözleşme yok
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

function Pill({
  round,
  onClick,
}: {
  round: ContractsRoundStat;
  onClick: () => void;
}) {
  const color = rarityColor(round.targetRarity);
  const profitColor = round.profitable
    ? 'var(--color-system-green)'
    : 'var(--color-system-red)';
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex h-8 shrink-0 items-center gap-1.5 rounded-[--radius-sm] px-2.5 text-[11px] font-semibold uppercase tabular-nums tracking-wider transition',
        'cursor-pointer hover:scale-[1.05]',
      )}
      style={{
        backgroundColor: `${color}1f`,
        color,
        boxShadow: `inset 0 0 0 1px ${color}33`,
      }}
      title="Sözleşme detayını aç"
    >
      <span>{rarityLabel(round.targetRarity)}</span>
      <span
        className="rounded-full px-1.5 py-0.5 text-[9px]"
        style={{ backgroundColor: `${profitColor}22`, color: profitColor }}
      >
        {round.profitable ? '+' : '−'}
      </span>
    </button>
  );
}
