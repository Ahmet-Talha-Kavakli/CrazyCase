'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@crazycase/ui/lib/cn';
import type { RouletteColor } from '@crazycase/game-roulette';

export interface RouletteHistoryItem {
  roundId: number;
  winningSlot: number;
  winningColor: RouletteColor;
  revealedServerSeed?: string;
  serverSeedHash?: string;
  nonce?: number;
}

interface Props {
  rounds: RouletteHistoryItem[];
  onSelect?: (item: RouletteHistoryItem) => void;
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
          key={`r-${round.roundId}`}
          slot={round.winningSlot}
          color={round.winningColor}
          onClick={onSelect !== undefined ? () => onSelect(round) : undefined}
        />
      ))}
    </div>
  );
}

function Pill({
  slot,
  color,
  onClick,
}: {
  slot: number;
  color: RouletteColor;
  onClick?: () => void;
}) {
  const palette = PILL_PALETTE[color];
  const interactive = onClick !== undefined;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!interactive}
      className={cn(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-[--radius-sm] text-[12px] font-semibold tabular-nums transition',
        interactive ? 'cursor-pointer hover:scale-[1.08]' : 'cursor-default',
      )}
      style={{
        background: palette.bg,
        color: palette.text,
        boxShadow: `inset 0 0 0 1px ${palette.border}`,
      }}
      title={interactive ? `Round detayını aç · slot ${slot}` : undefined}
    >
      {slot}
    </button>
  );
}

const PILL_PALETTE: Record<RouletteColor, { bg: string; border: string; text: string }> = {
  red: {
    bg: 'linear-gradient(135deg, #ff5b53 0%, #d62b22 100%)',
    border: 'rgba(255, 59, 48, 0.45)',
    text: '#ffffff',
  },
  black: {
    bg: 'linear-gradient(135deg, #38383a 0%, #1c1c1e 100%)',
    border: 'rgba(255, 255, 255, 0.12)',
    text: '#f2f2f7',
  },
  green: {
    bg: 'linear-gradient(135deg, #34d36c 0%, #1f9d4e 100%)',
    border: 'rgba(52, 199, 89, 0.55)',
    text: '#ffffff',
  },
};
