'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { RouletteColor } from '@crazycase/game-roulette';

export interface RouletteRoundStat {
  roundId: number;
  totalBetCC: string;
  totalPayoutCC: string;
  winningColor: RouletteColor;
  /** Which colours the player had bets on this round (for streak tracking). */
  betColors: RouletteColor[];
  won: boolean;
  endedAt: number;
}

interface ColorStreaks {
  red: number;
  black: number;
  green: number;
}

interface RouletteStatsState {
  rounds: RouletteRoundStat[];
  lifetimeRounds: number;
  lifetimeWageredCC: string;
  lifetimePayoutCC: string;
  biggestWinCC: string;
  currentStreak: number;
  highestStreak: number;
  /** Consecutive-rounds-that-landed-on-X across the whole table, for fun stats. */
  longestColorStreakSeen: ColorStreaks;
  currentColorStreak: ColorStreaks;
  recordRound: (round: RouletteRoundStat) => void;
  reset: () => void;
}

const emptyColorStreaks: ColorStreaks = { red: 0, black: 0, green: 0 };

const empty = {
  rounds: [] as RouletteRoundStat[],
  lifetimeRounds: 0,
  lifetimeWageredCC: '0',
  lifetimePayoutCC: '0',
  biggestWinCC: '0',
  currentStreak: 0,
  highestStreak: 0,
  longestColorStreakSeen: { ...emptyColorStreaks },
  currentColorStreak: { ...emptyColorStreaks },
};

export const useRouletteStats = create<RouletteStatsState>()(
  persist(
    (set, get) => ({
      ...empty,
      recordRound: (round) => {
        const prev = get();
        const wagered = BigInt(round.totalBetCC);
        const payout = BigInt(round.totalPayoutCC);
        const wageredTotal = (BigInt(prev.lifetimeWageredCC) + wagered).toString();
        const payoutTotal = (BigInt(prev.lifetimePayoutCC) + payout).toString();
        const winAmount = payout - wagered;
        const biggestWin =
          winAmount > BigInt(prev.biggestWinCC) ? winAmount.toString() : prev.biggestWinCC;
        const currentStreak = round.won ? prev.currentStreak + 1 : 0;
        const highestStreak = Math.max(prev.highestStreak, currentStreak);

        // Update the table-wide colour streaks.
        const nextCurrent: ColorStreaks = {
          red: round.winningColor === 'red' ? prev.currentColorStreak.red + 1 : 0,
          black: round.winningColor === 'black' ? prev.currentColorStreak.black + 1 : 0,
          green: round.winningColor === 'green' ? prev.currentColorStreak.green + 1 : 0,
        };
        const nextLongest: ColorStreaks = {
          red: Math.max(prev.longestColorStreakSeen.red, nextCurrent.red),
          black: Math.max(prev.longestColorStreakSeen.black, nextCurrent.black),
          green: Math.max(prev.longestColorStreakSeen.green, nextCurrent.green),
        };

        set({
          rounds: [round, ...prev.rounds].slice(0, 100),
          lifetimeRounds: prev.lifetimeRounds + 1,
          lifetimeWageredCC: wageredTotal,
          lifetimePayoutCC: payoutTotal,
          biggestWinCC: biggestWin,
          currentStreak,
          highestStreak,
          currentColorStreak: nextCurrent,
          longestColorStreakSeen: nextLongest,
        });
      },
      reset: () =>
        set({
          ...empty,
          longestColorStreakSeen: { ...emptyColorStreaks },
          currentColorStreak: { ...emptyColorStreaks },
        }),
    }),
    {
      name: 'crazycase.roulette.stats.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
