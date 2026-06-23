'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface DiceRoundStat {
  roundId: string;
  betCC: string;
  payoutCC: string;
  multiplier: number;
  guess: number;
  roll: number;
  won: boolean;
  endedAt: number;
}

interface DiceStatsState {
  rounds: DiceRoundStat[];
  recordRound: (r: DiceRoundStat) => void;
  reset: () => void;
}

export const useDiceStats = create<DiceStatsState>()(
  persist(
    (set, get) => ({
      rounds: [],
      recordRound: (r) => set({ rounds: [r, ...get().rounds].slice(0, 100) }),
      reset: () => set({ rounds: [] }),
    }),
    {
      name: 'crazycase.dice.stats.v2',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
