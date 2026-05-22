'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@crazycase/ui/lib/cn';
import type { WheelColor } from '@crazycase/game-wheel';

export interface WheelHistoryItem {
  roundId: number;
  winningSegment: number;
  winningColor: WheelColor;
  revealedServerSeed?: string;
  serverSeedHash?: string;
  nonce?: number;
}

interface Props {
  rounds: WheelHistoryItem[];
  onSelect?: (item: WheelHistoryItem) => void;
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
          color={round.winningColor}
          onClick={onSelect !== undefined ? () => onSelect(round) : undefined}
        />
      ))}
    </div>
  );
}

function Pill({ color, onClick }: { color: WheelColor; onClick?: () => void }) {
  const palette = PILL_PALETTE[color];
  const interactive = onClick !== undefined;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!interactive}
      className={cn(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums transition',
        interactive ? 'cursor-pointer hover:scale-[1.1]' : 'cursor-default',
      )}
      style={{
        background: palette.bg,
        color: palette.text,
        boxShadow: `inset 0 0 0 1px ${palette.border}`,
      }}
      title={interactive ? `Round detayını aç · ${PILL_LABEL[color]}` : undefined}
    >
      {PILL_MULT[color]}
    </button>
  );
}

const PILL_LABEL: Record<WheelColor, string> = {
  yellow: 'Sarı 2×',
  red: 'Kırmızı 5×',
  blue: 'Mavi 10×',
  gold: 'Altın 50×',
};

const PILL_MULT: Record<WheelColor, string> = {
  yellow: '2',
  red: '5',
  blue: '10',
  gold: '50',
};

const PILL_PALETTE: Record<WheelColor, { bg: string; border: string; text: string }> = {
  yellow: {
    bg: 'linear-gradient(135deg, #ffd64a 0%, #d39000 100%)',
    border: 'rgba(255, 204, 0, 0.55)',
    text: '#1a1300',
  },
  red: {
    bg: 'linear-gradient(135deg, #ff5b53 0%, #c91e16 100%)',
    border: 'rgba(255, 59, 48, 0.55)',
    text: '#ffffff',
  },
  blue: {
    bg: 'linear-gradient(135deg, #4aa6ff 0%, #0a4faa 100%)',
    border: 'rgba(64, 156, 255, 0.55)',
    text: '#ffffff',
  },
  gold: {
    bg: 'linear-gradient(135deg, #ffe27a 0%, #b8770e 100%)',
    border: 'rgba(255, 220, 80, 0.85)',
    text: '#2a1700',
  },
};
