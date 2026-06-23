'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface MinesRoundStat {
  roundId: string;
  betCC: string;
  payoutCC: string;
  multiplier: number;
  mineCount: number;
  safeReveals: number;
  busted: boolean;
  cashedOut: boolean;
  serverSeedHash: string;
  revealedServerSeed: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  mines: number[];
  revealed: number[];
  endedAt: number;
}

interface MinesStatsState {
  rounds: MinesRoundStat[];
  lifetimeRounds: number;
  lifetimeWageredCC: string;
  lifetimePayoutCC: string;
  biggestWinCC: string;
  biggestMultiplier: number;
  longestSafeStreak: number;
  currentStreak: number;
  highestStreak: number;
  recordRound: (round: MinesRoundStat) => void;
  reset: () => void;
}

const empty: Omit<MinesStatsState, 'recordRound' | 'reset'> = {
  rounds: [],
  lifetimeRounds: 0,
  lifetimeWageredCC: '0',
  lifetimePayoutCC: '0',
  biggestWinCC: '0',
  biggestMultiplier: 0,
  longestSafeStreak: 0,
  currentStreak: 0,
  highestStreak: 0,
};

export const useMinesStats = create<MinesStatsState>()(
  persist(
    (set, get) => ({
      ...empty,
      recordRound: (round) => {
        const prev = get();
        const wageredTotal = (BigInt(prev.lifetimeWageredCC) + BigInt(round.betCC)).toString();
        const payoutTotal = (BigInt(prev.lifetimePayoutCC) + BigInt(round.payoutCC)).toString();
        const winAmount = BigInt(round.payoutCC) - BigInt(round.betCC);
        const biggestWin =
          winAmount > BigInt(prev.biggestWinCC) ? winAmount.toString() : prev.biggestWinCC;
        const biggestMult = !round.busted
          ? Math.max(prev.biggestMultiplier, round.multiplier)
          : prev.biggestMultiplier;
        const longestSafeStreak = Math.max(prev.longestSafeStreak, round.safeReveals);
        const won = round.cashedOut && !round.busted;
        const currentStreak = won ? prev.currentStreak + 1 : 0;
        const highestStreak = Math.max(prev.highestStreak, currentStreak);
        set({
          rounds: [round, ...prev.rounds].slice(0, 100),
          lifetimeRounds: prev.lifetimeRounds + 1,
          lifetimeWageredCC: wageredTotal,
          lifetimePayoutCC: payoutTotal,
          biggestWinCC: biggestWin,
          biggestMultiplier: biggestMult,
          longestSafeStreak,
          currentStreak,
          highestStreak,
        });
      },
      reset: () => set(empty),
    }),
    {
      name: 'crazycase.mines.stats.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
