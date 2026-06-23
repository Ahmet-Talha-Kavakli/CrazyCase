'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { ContractDifficulty } from '@crazycase/game-contracts';
import type { SkinRarity } from '@crazycase/core';

export interface ContractRoundStat {
  roundId: string;
  inputValueCC: string;
  wonSkinId: string;
  wonSkinName: string;
  wonSkinImageUrl: string;
  wonSkinRarity: SkinRarity;
  wonValueCC: string;
  netCC: string;
  difficulty: ContractDifficulty;
  endedAt: number;
}

interface ContractsStatsState {
  rounds: ContractRoundStat[];
  recordRound: (r: ContractRoundStat) => void;
  reset: () => void;
}

export const useContractsStats = create<ContractsStatsState>()(
  persist(
    (set, get) => ({
      rounds: [],
      recordRound: (r) => set({ rounds: [r, ...get().rounds].slice(0, 100) }),
      reset: () => set({ rounds: [] }),
    }),
    {
      name: 'crazycase.contracts.stats.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
