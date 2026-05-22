'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { CoinflipSide } from '@crazycase/game-coinflip';

export interface CoinflipRoundStat {
  coinflipId: string;
  side: CoinflipSide;
  betCC: string;
  payoutCC: string;
  won: boolean;
  winnerSide: CoinflipSide;
  endedAt: number;
}

interface CoinflipStatsState {
  rounds: CoinflipRoundStat[];
  lifetimeRounds: number;
  lifetimeWins: number;
  lifetimeWageredCC: string;
  lifetimePayoutCC: string;
  biggestWinCC: string;
  highestStreak: number;
  currentStreak: number;
  recordRound: (round: CoinflipRoundStat) => void;
  reset: () => void;
}

const empty = {
  rounds: [],
  lifetimeRounds: 0,
  lifetimeWins: 0,
  lifetimeWageredCC: '0',
  lifetimePayoutCC: '0',
  biggestWinCC: '0',
  highestStreak: 0,
  currentStreak: 0,
};

export const useCoinflipStats = create<CoinflipStatsState>()(
  persist(
    (set, get) => ({
      ...empty,
      recordRound: (round) => {
        const prev = get();
        // Idempotent on coinflipId — if the round is replayed (StrictMode, retry)
        // we don't double-count.
        if (prev.rounds.some((r) => r.coinflipId === round.coinflipId)) {
          return;
        }
        const wagered = (BigInt(prev.lifetimeWageredCC) + BigInt(round.betCC)).toString();
        const payout = (BigInt(prev.lifetimePayoutCC) + BigInt(round.payoutCC)).toString();
        const net = BigInt(round.payoutCC) - BigInt(round.betCC);
        const biggestWin =
          round.won && net > BigInt(prev.biggestWinCC) ? net.toString() : prev.biggestWinCC;
        const currentStreak = round.won ? prev.currentStreak + 1 : 0;
        const highestStreak = Math.max(prev.highestStreak, currentStreak);
        set({
          rounds: [round, ...prev.rounds].slice(0, 100),
          lifetimeRounds: prev.lifetimeRounds + 1,
          lifetimeWins: prev.lifetimeWins + (round.won ? 1 : 0),
          lifetimeWageredCC: wagered,
          lifetimePayoutCC: payout,
          biggestWinCC: biggestWin,
          currentStreak,
          highestStreak,
        });
      },
      reset: () => set(empty),
    }),
    {
      name: 'crazycase.coinflip.stats.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
