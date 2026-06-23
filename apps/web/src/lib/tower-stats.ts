'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { TowerDifficulty } from '@crazycase/game-tower';

export interface TowerRoundStat {
  roundId: string;
  betCC: string;
  payoutCC: string;
  multiplier: number;
  difficulty: TowerDifficulty;
  safeRows: number;
  busted: boolean;
  cashedOut: boolean;
  endedAt: number;
}

interface TowerStatsState {
  rounds: TowerRoundStat[];
  recordRound: (round: TowerRoundStat) => void;
  reset: () => void;
}

export const useTowerStats = create<TowerStatsState>()(
  persist(
    (set, get) => ({
      rounds: [],
      recordRound: (round) => {
        set({ rounds: [round, ...get().rounds].slice(0, 100) });
      },
      reset: () => set({ rounds: [] }),
    }),
    {
      name: 'crazycase.tower.stats.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
