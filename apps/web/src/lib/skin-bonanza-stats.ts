'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface SkinBonanzaRoundStat {
  roundId: string;
  nonce: number;
  mode: 'base' | 'ante' | 'buy';
  betCents: number;
  costCents: number;
  payoutCents: number;
  totalWinMultiple: number;
  freeSpinsTriggered: boolean;
  endedAt: number;
}

interface StatsState {
  rounds: SkinBonanzaRoundStat[];
  addRound: (round: SkinBonanzaRoundStat) => void;
  reset: () => void;
}

export const useSkinBonanzaStats = create<StatsState>()(
  persist(
    (set) => ({
      rounds: [],
      addRound: (round) =>
        set((state) => ({
          rounds: [round, ...state.rounds].slice(0, 100),
        })),
      reset: () => set({ rounds: [] }),
    }),
    {
      name: 'crazycase.skin-bonanza.stats.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
