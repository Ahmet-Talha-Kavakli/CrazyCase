'use client';

import { Skull } from 'lucide-react';

export interface TowerHistoryItem {
  roundId: string;
  multiplier: number;
  busted: boolean;
  difficulty: string;
}

interface Props {
  rounds: TowerHistoryItem[];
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

export function TowerHistoryStrip({ rounds }: Props) {
  if (rounds.length === 0) return null;
  return (
    <div className="tower-history">
      {rounds.slice(0, 30).map((r) => {
        const tier = bucket(r.multiplier, r.busted);
        const s = STYLES[tier];
        return (
          <span
            key={r.roundId}
            className="tower-history__chip"
            style={{ color: s.color, background: s.bg, borderColor: s.border }}
            title={`${r.difficulty} · ${r.busted ? 'Düşüş' : r.multiplier.toFixed(2) + '×'}`}
          >
            {r.busted ? <Skull size={13} strokeWidth={2.4} /> : `${r.multiplier.toFixed(2)}×`}
          </span>
        );
      })}
    </div>
  );
}
