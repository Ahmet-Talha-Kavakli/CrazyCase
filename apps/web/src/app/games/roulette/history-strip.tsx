'use client';

import type { RouletteColor } from '@crazycase/game-roulette';

export interface HistoryItem {
  roundId: number;
  winningSlot: number;
  winningColor: RouletteColor;
}

interface Props {
  rounds: HistoryItem[];
}

const COLOR_BG: Record<RouletteColor, string> = {
  red: '#dc2626',
  green: '#10b981',
  black: '#1f2937',
};
const COLOR_SYMBOL: Record<RouletteColor, string> = {
  red: 'R', green: '★', black: 'B',
};

export function HistoryStrip({ rounds }: Props) {
  if (rounds.length === 0) {
    return (
      <div
        className="flex items-center gap-2 text-[11px] font-semibold uppercase"
        style={{ letterSpacing: '0.10em', color: 'var(--color-label-tertiary)' }}
      >
        <span
          className="inline-grid size-[24px] place-items-center rounded-full text-[12px]"
          style={{
            background: 'var(--color-surface-primary)',
            border: '1px solid var(--color-border-subtle)',
            color: 'var(--color-label-secondary)',
          }}
        >
          ↻
        </span>
        İlk dönüş bekleniyor…
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1.5 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
      <span
        className="inline-grid size-[24px] shrink-0 place-items-center rounded-full text-[12px]"
        style={{
          background: 'var(--color-surface-primary)',
          border: '1px solid var(--color-border-subtle)',
          color: 'var(--color-label-secondary)',
        }}
        title="Son round geçmişi"
      >
        ↻
      </span>
      {rounds.slice(0, 30).map((r) => (
        <span
          key={r.roundId}
          title={`Round #${r.roundId} · ${r.winningColor}`}
          className="grid size-[28px] shrink-0 place-items-center rounded-[7px] text-[12px] font-bold transition-transform hover:scale-[1.05]"
          style={{
            background: COLOR_BG[r.winningColor],
            color: '#fff',
            boxShadow: '0 2px 6px rgba(20,25,35,0.10)',
          }}
        >
          {COLOR_SYMBOL[r.winningColor]}
        </span>
      ))}
    </div>
  );
}
