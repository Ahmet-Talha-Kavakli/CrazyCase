'use client';

import { Bomb } from 'lucide-react';

export interface MinesHistoryItem {
  roundId: string;
  multiplier: number;
  busted: boolean;
  mineCount: number;
}

interface Props {
  rounds: MinesHistoryItem[];
  onSelect?: (item: MinesHistoryItem) => void;
}

function bucket(m: number, busted: boolean): 'w' | 'm' | 'l' {
  if (busted) return 'l';
  if (m >= 5) return 'w';
  if (m >= 2) return 'm';
  return 'l';
}

const STYLES = {
  w: { color: '#047857', bg: '#d1fae5', border: '#6ee7b7' },
  m: { color: '#b45309', bg: '#fef3c7', border: '#fcd34d' },
  l: { color: '#b91c1c', bg: '#fee2e2', border: '#fca5a5' },
} as const;

export function MinesHistoryStrip({ rounds, onSelect }: Props) {
  if (rounds.length === 0) {
    return (
      <div className="mines-history mines-history--empty">
        Henüz round oynanmadı. İlk grid'ini aç.
      </div>
    );
  }

  return (
    <div className="mines-history">
      {rounds.slice(0, 30).map((r) => {
        const tier = bucket(r.multiplier, r.busted);
        const s = STYLES[tier];
        return (
          <button
            key={r.roundId}
            type="button"
            onClick={() => onSelect?.(r)}
            className="mines-history__chip"
            style={{
              color: s.color,
              background: s.bg,
              borderColor: s.border,
            }}
            title={`${r.mineCount} mayın · ${r.busted ? 'Bust' : r.multiplier.toFixed(2) + '×'}`}
          >
            {r.busted ? <Bomb size={13} strokeWidth={2.4} /> : `${r.multiplier.toFixed(2)}×`}
          </button>
        );
      })}
    </div>
  );
}
