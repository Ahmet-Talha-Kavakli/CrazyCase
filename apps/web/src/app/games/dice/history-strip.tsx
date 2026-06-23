'use client';

import { X } from 'lucide-react';

export interface DiceHistoryItem {
  roundId: string;
  multiplier: number;
  roll: number;
  guess: number;
  won: boolean;
}

interface Props {
  rounds: DiceHistoryItem[];
}

export function DiceHistoryStrip({ rounds }: Props) {
  if (rounds.length === 0) return null;
  return (
    <div className="dice-history">
      {rounds.slice(0, 30).map((r) => (
        <span
          key={r.roundId}
          className="dice-history__chip"
          data-won={r.won}
          title={`Tahmin ${r.guess} · Geldi ${r.roll}${r.won ? ` · ${r.multiplier.toFixed(2)}×` : ''}`}
        >
          {r.won ? `${r.roll}` : <X size={13} strokeWidth={2.6} />}
        </span>
      ))}
    </div>
  );
}
