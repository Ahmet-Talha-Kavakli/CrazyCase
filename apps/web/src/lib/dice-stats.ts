'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { DiceDirection } from '@crazycase/game-dice';

export interface DiceRoundStat {
  roundId: string;
  betCC: string;
  payoutCC: string;
  multiplier: number;
  probability: number;
  target: number;
  direction: DiceDirection;
  roll: number;
  won: boolean;
  serverSeedHash: string;
  revealedServerSeed: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  endedAt: number;
}

interface DiceStatsState {
  rounds: DiceRoundStat[];
  lifetimeRounds: number;
  lifetimeWageredCC: string;
  lifetimePayoutCC: string;
  biggestWinCC: string;
  biggestMultiplier: number;
  longestWinStreak: number;
  currentStreak: number;
  recordRound: (round: DiceRoundStat) => void;
  reset: () => void;
}

const empty: Omit<DiceStatsState, 'recordRound' | 'reset'> = {
  rounds: [],
  lifetimeRounds: 0,
  lifetimeWageredCC: '0',
  lifetimePayoutCC: '0',
  biggestWinCC: '0',
  biggestMultiplier: 0,
  longestWinStreak: 0,
  currentStreak: 0,
};

export const useDiceStats = create<DiceStatsState>()(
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
        const biggestMult = round.won
          ? Math.max(prev.biggestMultiplier, round.multiplier)
          : prev.biggestMultiplier;
        const currentStreak = round.won ? prev.currentStreak + 1 : 0;
        const longestWinStreak = Math.max(prev.longestWinStreak, currentStreak);
        set({
          rounds: [round, ...prev.rounds].slice(0, 100),
          lifetimeRounds: prev.lifetimeRounds + 1,
          lifetimeWageredCC: wageredTotal,
          lifetimePayoutCC: payoutTotal,
          biggestWinCC: biggestWin,
          biggestMultiplier: biggestMult,
          longestWinStreak,
          currentStreak,
        });
      },
      reset: () => set(empty),
    }),
    {
      name: 'crazycase.dice.stats.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
