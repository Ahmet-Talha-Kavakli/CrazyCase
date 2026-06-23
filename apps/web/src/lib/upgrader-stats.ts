'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface UpgraderRoundStat {
  roundId: string;
  betCC: string;
  payoutCC: string;
  multiplier: number;
  probability: number;
  rollValue: number;
  won: boolean;
  targetSkinId: string;
  targetHashName: string;
  targetImage: string;
  targetRarity: string;
  endedAt: number;
}

interface UpgraderStatsState {
  rounds: UpgraderRoundStat[];
  recordRound: (r: UpgraderRoundStat) => void;
  reset: () => void;
}

export const useUpgraderStats = create<UpgraderStatsState>()(
  persist(
    (set, get) => ({
      rounds: [],
      recordRound: (r) => set({ rounds: [r, ...get().rounds].slice(0, 100) }),
      reset: () => set({ rounds: [] }),
    }),
    {
      name: 'crazycase.upgrader.stats.v3',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
