'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { WheelColor } from '@crazycase/game-wheel';

export interface WheelRoundStat {
  roundId: number;
  totalBetCC: string;
  totalPayoutCC: string;
  winningColor: WheelColor;
  /** Which colours the player had bets on this round (for streak tracking). */
  betColors: WheelColor[];
  won: boolean;
  endedAt: number;
}

interface ColorStreaks {
  yellow: number;
  red: number;
  blue: number;
  gold: number;
}

interface WheelStatsState {
  rounds: WheelRoundStat[];
  lifetimeRounds: number;
  lifetimeWageredCC: string;
  lifetimePayoutCC: string;
  biggestWinCC: string;
  currentStreak: number;
  highestStreak: number;
  /** Consecutive-rounds-that-landed-on-X across the whole table, for fun stats. */
  longestColorStreakSeen: ColorStreaks;
  currentColorStreak: ColorStreaks;
  /** Total gold hits observed (rare jackpot tier). */
  goldHits: number;
  recordRound: (round: WheelRoundStat) => void;
  reset: () => void;
}

const emptyColorStreaks: ColorStreaks = { yellow: 0, red: 0, blue: 0, gold: 0 };

const empty = {
  rounds: [] as WheelRoundStat[],
  lifetimeRounds: 0,
  lifetimeWageredCC: '0',
  lifetimePayoutCC: '0',
  biggestWinCC: '0',
  currentStreak: 0,
  highestStreak: 0,
  longestColorStreakSeen: { ...emptyColorStreaks },
  currentColorStreak: { ...emptyColorStreaks },
  goldHits: 0,
};

export const useWheelStats = create<WheelStatsState>()(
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
          yellow: round.winningColor === 'yellow' ? prev.currentColorStreak.yellow + 1 : 0,
          red: round.winningColor === 'red' ? prev.currentColorStreak.red + 1 : 0,
          blue: round.winningColor === 'blue' ? prev.currentColorStreak.blue + 1 : 0,
          gold: round.winningColor === 'gold' ? prev.currentColorStreak.gold + 1 : 0,
        };
        const nextLongest: ColorStreaks = {
          yellow: Math.max(prev.longestColorStreakSeen.yellow, nextCurrent.yellow),
          red: Math.max(prev.longestColorStreakSeen.red, nextCurrent.red),
          blue: Math.max(prev.longestColorStreakSeen.blue, nextCurrent.blue),
          gold: Math.max(prev.longestColorStreakSeen.gold, nextCurrent.gold),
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
          goldHits: prev.goldHits + (round.winningColor === 'gold' ? 1 : 0),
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
      name: 'crazycase.wheel.stats.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
