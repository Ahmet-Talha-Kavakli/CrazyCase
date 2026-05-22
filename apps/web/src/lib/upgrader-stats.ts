'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface UpgraderRoundStat {
  roundId: string;
  sourceSkinId: string;
  sourceSkinName: string;
  sourceSkinRarity: string;
  sourcePriceCC: string;
  targetSkinId: string;
  targetSkinName: string;
  targetSkinRarity: string;
  targetPriceCC: string;
  /** target/source as a number — readback for display. */
  multiplier: number;
  /** Success probability [0, 1]. */
  probability: number;
  /** PF uniform float that decided the outcome. */
  rollValue: number;
  won: boolean;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  endedAt: number;
}

interface UpgraderStatsState {
  rounds: UpgraderRoundStat[];
  lifetimeRounds: number;
  lifetimeSuccesses: number;
  /** Largest target/source multiplier ever won. */
  biggestJumpMultiplier: number;
  /** Largest CC delta ever won (target − source). */
  biggestJumpCC: string;
  currentStreak: number;
  longestStreak: number;
  recordRound: (round: UpgraderRoundStat) => void;
  reset: () => void;
}

const empty: Omit<UpgraderStatsState, 'recordRound' | 'reset'> = {
  rounds: [],
  lifetimeRounds: 0,
  lifetimeSuccesses: 0,
  biggestJumpMultiplier: 0,
  biggestJumpCC: '0',
  currentStreak: 0,
  longestStreak: 0,
};

export const useUpgraderStats = create<UpgraderStatsState>()(
  persist(
    (set, get) => ({
      ...empty,
      recordRound: (round) => {
        const prev = get();
        const jumpCC = round.won
          ? BigInt(round.targetPriceCC) - BigInt(round.sourcePriceCC)
          : 0n;
        const biggestJumpCC =
          jumpCC > BigInt(prev.biggestJumpCC) ? jumpCC.toString() : prev.biggestJumpCC;
        const biggestJumpMultiplier = round.won
          ? Math.max(prev.biggestJumpMultiplier, round.multiplier)
          : prev.biggestJumpMultiplier;
        const currentStreak = round.won ? prev.currentStreak + 1 : 0;
        const longestStreak = Math.max(prev.longestStreak, currentStreak);
        set({
          rounds: [round, ...prev.rounds].slice(0, 100),
          lifetimeRounds: prev.lifetimeRounds + 1,
          lifetimeSuccesses: prev.lifetimeSuccesses + (round.won ? 1 : 0),
          biggestJumpMultiplier,
          biggestJumpCC,
          currentStreak,
          longestStreak,
        });
      },
      reset: () => set(empty),
    }),
    {
      name: 'crazycase.upgrader.stats.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
