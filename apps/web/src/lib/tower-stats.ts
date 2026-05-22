'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { TowerDifficulty } from '@crazycase/game-tower';

export interface TowerRoundStat {
  roundId: string;
  betCC: string;
  payoutCC: string;
  multiplier: number;
  difficulty: TowerDifficulty;
  rows: number;
  cols: number;
  minesPerRow: number;
  level: number;
  busted: boolean;
  serverSeedHash: string;
  revealedServerSeed: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  layout: number[][];
  revealed: number[];
  endedAt: number;
}

interface TowerStatsState {
  rounds: TowerRoundStat[];
  lifetimeRounds: number;
  lifetimeWageredCC: string;
  lifetimePayoutCC: string;
  biggestWinCC: string;
  biggestMultiplier: number;
  longestClimb: number;
  currentStreak: number;
  highestStreak: number;
  recordRound: (round: TowerRoundStat) => void;
  reset: () => void;
}

const empty: Omit<TowerStatsState, 'recordRound' | 'reset'> = {
  rounds: [],
  lifetimeRounds: 0,
  lifetimeWageredCC: '0',
  lifetimePayoutCC: '0',
  biggestWinCC: '0',
  biggestMultiplier: 0,
  longestClimb: 0,
  currentStreak: 0,
  highestStreak: 0,
};

export const useTowerStats = create<TowerStatsState>()(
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
        const longestClimb = Math.max(prev.longestClimb, round.level);
        const won = !round.busted;
        const currentStreak = won ? prev.currentStreak + 1 : 0;
        const highestStreak = Math.max(prev.highestStreak, currentStreak);
        set({
          rounds: [round, ...prev.rounds].slice(0, 100),
          lifetimeRounds: prev.lifetimeRounds + 1,
          lifetimeWageredCC: wageredTotal,
          lifetimePayoutCC: payoutTotal,
          biggestWinCC: biggestWin,
          biggestMultiplier: biggestMult,
          longestClimb,
          currentStreak,
          highestStreak,
        });
      },
      reset: () => set(empty),
    }),
    {
      name: 'crazycase.tower.stats.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
