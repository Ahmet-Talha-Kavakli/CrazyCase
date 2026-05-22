'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { PlinkoRisk, PlinkoRows, PlinkoStep } from '@crazycase/game-plinko';

/**
 * Per-round record persisted client-side (free-play). Mirrors MinesRoundStat
 * structure. The PF triple (server seed hash, revealed server seed, client
 * seed, nonce) plus rngRaw lets the round-detail modal verify the round
 * offline.
 */
export interface PlinkoRoundStat {
  roundId: string;
  betCC: string;
  payoutCC: string;
  multiplier: number;
  rows: PlinkoRows;
  risk: PlinkoRisk;
  path: PlinkoStep[];
  bucketIndex: number;
  serverSeedHash: string;
  revealedServerSeed: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  endedAt: number;
}

interface PlinkoStatsState {
  rounds: PlinkoRoundStat[];
  lifetimeRounds: number;
  lifetimeWageredCC: string;
  lifetimePayoutCC: string;
  biggestWinCC: string;
  biggestMultiplier: number;
  bestBucketIndex: number | null;
  currentStreak: number;
  highestStreak: number;
  recordRound: (round: PlinkoRoundStat) => void;
  reset: () => void;
}

const empty: Omit<PlinkoStatsState, 'recordRound' | 'reset'> = {
  rounds: [],
  lifetimeRounds: 0,
  lifetimeWageredCC: '0',
  lifetimePayoutCC: '0',
  biggestWinCC: '0',
  biggestMultiplier: 0,
  bestBucketIndex: null,
  currentStreak: 0,
  highestStreak: 0,
};

export const usePlinkoStats = create<PlinkoStatsState>()(
  persist(
    (set, get) => ({
      ...empty,
      recordRound: (round) => {
        const prev = get();
        const wageredTotal = (BigInt(prev.lifetimeWageredCC) + BigInt(round.betCC)).toString();
        const payoutTotal = (BigInt(prev.lifetimePayoutCC) + BigInt(round.payoutCC)).toString();
        const net = BigInt(round.payoutCC) - BigInt(round.betCC);
        const biggestWin =
          net > BigInt(prev.biggestWinCC) ? net.toString() : prev.biggestWinCC;
        const biggestMultiplier = Math.max(prev.biggestMultiplier, round.multiplier);
        const bestBucketIndex =
          round.multiplier === biggestMultiplier ? round.bucketIndex : prev.bestBucketIndex;
        const won = net > 0n;
        const currentStreak = won ? prev.currentStreak + 1 : 0;
        const highestStreak = Math.max(prev.highestStreak, currentStreak);
        set({
          rounds: [round, ...prev.rounds].slice(0, 100),
          lifetimeRounds: prev.lifetimeRounds + 1,
          lifetimeWageredCC: wageredTotal,
          lifetimePayoutCC: payoutTotal,
          biggestWinCC: biggestWin,
          biggestMultiplier,
          bestBucketIndex,
          currentStreak,
          highestStreak,
        });
      },
      reset: () => set(empty),
    }),
    {
      name: 'crazycase.plinko.stats.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
