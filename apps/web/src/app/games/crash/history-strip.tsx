'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@crazycase/ui/lib/cn';

export interface HistoryStripItem {
  roundId: string;
  roundNumber: number;
  multiplier: number;
  busted: boolean;
  revealedServerSeed?: string;
  serverSeedHash?: string;
  nonce?: number;
}

interface Props {
  rounds: HistoryStripItem[];
  onSelect?: (item: HistoryStripItem) => void;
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
        <Pill
          key={round.roundId}
          multiplier={round.multiplier}
          busted={round.busted}
          onClick={onSelect !== undefined ? () => onSelect(round) : undefined}
        />
      ))}
    </div>
  );
}

function Pill({
  multiplier,
  busted,
  onClick,
}: {
  multiplier: number;
  busted: boolean;
  onClick?: () => void;
}) {
  const tier = multiplierTier(multiplier);
  const interactive = onClick !== undefined;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!interactive}
      className={cn(
        'group flex h-8 shrink-0 items-center rounded-[--radius-sm] px-2.5 text-[12px] font-semibold tabular-nums transition',
        busted ? 'opacity-95' : 'opacity-100',
        interactive ? 'cursor-pointer hover:scale-[1.05]' : 'cursor-default',
      )}
      style={{
        backgroundColor: `${tier.color}1f`,
        color: tier.color,
        boxShadow: `inset 0 0 0 1px ${tier.color}33`,
      }}
      title={interactive ? 'Round detayını aç' : undefined}
    >
      {multiplier.toFixed(2)}×
    </button>
  );
}

function multiplierTier(m: number): { color: string } {
  if (m < 1.5) return { color: 'var(--color-system-red)' };
  if (m < 2) return { color: 'var(--color-system-orange)' };
  if (m < 5) return { color: 'var(--color-system-yellow)' };
  if (m < 10) return { color: 'var(--color-system-green)' };
  return { color: 'var(--color-accent)' };
}
