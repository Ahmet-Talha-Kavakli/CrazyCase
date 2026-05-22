'use client';

import { useEffect, useRef } from 'react';
import { Zap } from 'lucide-react';
import { cn } from '@crazycase/ui/lib/cn';

export interface HistoryStripItem {
  roundId: string;
  roundNumber: number;
  multiplier: number;
  busted: boolean;
  rushed: boolean;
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
          rushed={round.rushed}
          onClick={onSelect !== undefined ? () => onSelect(round) : undefined}
        />
      ))}
    </div>
  );
}

function Pill({
  multiplier,
  rushed,
  onClick,
}: {
  multiplier: number;
  rushed: boolean;
  onClick?: () => void;
}) {
  const tier = rushed ? { color: 'var(--color-system-red)' } : multiplierTier(multiplier);
  const interactive = onClick !== undefined;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!interactive}
      className={cn(
        'group flex h-8 shrink-0 items-center gap-1 rounded-[--radius-sm] px-2.5 text-[12px] font-semibold tabular-nums transition',
        interactive ? 'cursor-pointer hover:scale-[1.05]' : 'cursor-default',
        rushed && 'shadow-[0_0_12px_0_rgba(255,59,48,0.45)]',
      )}
      style={{
        backgroundColor: rushed ? `${tier.color}33` : `${tier.color}1f`,
        color: tier.color,
        boxShadow: rushed
          ? `inset 0 0 0 1px ${tier.color}88, 0 0 14px 0 ${tier.color}55`
          : `inset 0 0 0 1px ${tier.color}33`,
      }}
      title={
        interactive
          ? rushed
            ? 'RUSH · anlık patlama — round detayını aç'
            : 'Round detayını aç'
          : undefined
      }
    >
      {rushed && <Zap className="h-3 w-3" aria-hidden />}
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
