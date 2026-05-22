'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { SkinRarity } from '@crazycase/core';

export interface ContractsRoundStat {
  roundId: string;
  sourceRarity: SkinRarity;
  targetRarity: SkinRarity;
  /** Sum of priceCC of all 10 sacrificed skins, as a base-10 string. */
  inputValueCC: string;
  /** priceCC of the produced skin, as a base-10 string. */
  outputValueCC: string;
  /** outputValueCC ≥ inputValueCC at settle time. */
  profitable: boolean;
  wonSkinId: string;
  wonSkinName: string;
  wonSkinImageUrl: string;
  /** Source skin display names, kept short — first 3 unique names for history UX. */
  sourceSummary: string[];
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  endedAt: number;
}

interface ContractsStatsState {
  rounds: ContractsRoundStat[];
  lifetimeRounds: number;
  /** Total inputValueCC across all contracts ever run. */
  lifetimeInputCC: string;
  /** Total outputValueCC across all contracts ever run. */
  lifetimeOutputCC: string;
  /** Largest single +(outputValueCC − inputValueCC). */
  biggestWinCC: string;
  /** Longest streak of consecutive profitable contracts. */
  longestProfitStreak: number;
  /** Live counter — reset on a loss, equals longestProfitStreak if at a peak. */
  currentProfitStreak: number;
  /** Per-tier counts of how many times the player upgraded out of that source tier. */
  upgradesBySource: Partial<Record<SkinRarity, number>>;
  recordRound: (round: ContractsRoundStat) => void;
  reset: () => void;
}

const empty: Omit<ContractsStatsState, 'recordRound' | 'reset'> = {
  rounds: [],
  lifetimeRounds: 0,
  lifetimeInputCC: '0',
  lifetimeOutputCC: '0',
  biggestWinCC: '0',
  longestProfitStreak: 0,
  currentProfitStreak: 0,
  upgradesBySource: {},
};

export const useContractsStats = create<ContractsStatsState>()(
  persist(
    (set, get) => ({
      ...empty,
      recordRound: (round) => {
        const prev = get();
        const input = BigInt(round.inputValueCC);
        const output = BigInt(round.outputValueCC);
        const delta = output - input;
        const newInput = (BigInt(prev.lifetimeInputCC) + input).toString();
        const newOutput = (BigInt(prev.lifetimeOutputCC) + output).toString();
        const biggest =
          delta > BigInt(prev.biggestWinCC) ? delta.toString() : prev.biggestWinCC;
        const currentStreak = round.profitable ? prev.currentProfitStreak + 1 : 0;
        const longestStreak = Math.max(prev.longestProfitStreak, currentStreak);
        const upgrades = { ...prev.upgradesBySource };
        upgrades[round.sourceRarity] = (upgrades[round.sourceRarity] ?? 0) + 1;
        set({
          rounds: [round, ...prev.rounds].slice(0, 100),
          lifetimeRounds: prev.lifetimeRounds + 1,
          lifetimeInputCC: newInput,
          lifetimeOutputCC: newOutput,
          biggestWinCC: biggest,
          currentProfitStreak: currentStreak,
          longestProfitStreak: longestStreak,
          upgradesBySource: upgrades,
        });
      },
      reset: () => set(empty),
    }),
    {
      name: 'crazycase.contracts.stats.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
