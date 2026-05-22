'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface CrashPlusRoundStat {
  roundId: number;
  betCC: string;
  payoutCC: string;
  multiplier: number;
  busted: boolean;
  rushed: boolean;
  endedAt: number;
}

interface CrashPlusStatsState {
  rounds: CrashPlusRoundStat[];
  lifetimeRounds: number;
  lifetimeWageredCC: string;
  lifetimePayoutCC: string;
  biggestWinCC: string;
  biggestMultiplier: number;
  highestStreak: number;
  currentStreak: number;
  /**
   * Number of Rush rounds the player has personally been bet-in for (lifetime).
   * Used for the personal-stats "Rush'a yakalandın" tile.
   */
  rushedRoundsBet: number;
  recordRound: (round: CrashPlusRoundStat) => void;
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
  rushedRoundsBet: 0,
};

export const useCrashPlusStats = create<CrashPlusStatsState>()(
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
        const biggestMult = !round.busted
          ? Math.max(prev.biggestMultiplier, round.multiplier)
          : prev.biggestMultiplier;
        const currentStreak = won ? prev.currentStreak + 1 : 0;
        const highestStreak = Math.max(prev.highestStreak, currentStreak);
        const rushedRoundsBet = prev.rushedRoundsBet + (round.rushed ? 1 : 0);
        set({
          rounds: [round, ...prev.rounds].slice(0, 100),
          lifetimeRounds: prev.lifetimeRounds + 1,
          lifetimeWageredCC: wageredTotal,
          lifetimePayoutCC: payoutTotal,
          biggestWinCC: biggestWin,
          biggestMultiplier: biggestMult,
          currentStreak,
          highestStreak,
          rushedRoundsBet,
        });
      },
      reset: () => set(empty),
    }),
    {
      name: 'crazycase.crash-plus.stats.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
