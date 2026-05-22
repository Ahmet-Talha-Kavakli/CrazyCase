'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface CrashRoundStat {
  roundId: number;
  betCC: string;
  payoutCC: string;
  multiplier: number;
  busted: boolean;
  endedAt: number;
}

interface CrashStatsState {
  rounds: CrashRoundStat[];
  lifetimeRounds: number;
  lifetimeWageredCC: string;
  lifetimePayoutCC: string;
  biggestWinCC: string;
  biggestMultiplier: number;
  highestStreak: number;
  currentStreak: number;
  recordRound: (round: CrashRoundStat) => void;
  reset: () => void;
}

const empty = {
  rounds: [],
  lifetimeRounds: 0,
  lifetimeWageredCC: '0',
  lifetimePayoutCC: '0',
  biggestWinCC: '0',
  biggestMultiplier: 0,
  highestStreak: 0,
  currentStreak: 0,
};

export const useCrashStats = create<CrashStatsState>()(
  persist(
    (set, get) => ({
      ...empty,
      recordRound: (round) => {
        const prev = get();
        const wageredTotal = (BigInt(prev.lifetimeWageredCC) + BigInt(round.betCC)).toString();
        const payoutTotal = (BigInt(prev.lifetimePayoutCC) + BigInt(round.payoutCC)).toString();
        const won = !round.busted;
        const winAmount = BigInt(round.payoutCC) - BigInt(round.betCC);
        const biggestWin =
          winAmount > BigInt(prev.biggestWinCC) ? winAmount.toString() : prev.biggestWinCC;
        const biggestMult = !round.busted ? Math.max(prev.biggestMultiplier, round.multiplier) : prev.biggestMultiplier;
        const currentStreak = won ? prev.currentStreak + 1 : 0;
        const highestStreak = Math.max(prev.highestStreak, currentStreak);
        set({
          rounds: [round, ...prev.rounds].slice(0, 100),
          lifetimeRounds: prev.lifetimeRounds + 1,
          lifetimeWageredCC: wageredTotal,
          lifetimePayoutCC: payoutTotal,
          biggestWinCC: biggestWin,
          biggestMultiplier: biggestMult,
          currentStreak,
          highestStreak,
        });
      },
      reset: () => set(empty),
    }),
    {
      name: 'crazycase.crash.stats.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
