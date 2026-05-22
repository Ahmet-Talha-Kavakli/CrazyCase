'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { SlotSymbol, WinGroup } from '@crazycase/game-slot';

/**
 * Per-spin record persisted client-side (free-play). Mirrors PlinkoRoundStat
 * structure. The PF triple (server seed hash, revealed server seed, client
 * seed, nonce) plus rngRaw lets the round-detail modal verify the spin
 * offline.
 */
export interface SlotRoundStat {
  roundId: string;
  betCC: string;
  payoutCC: string;
  multiplier: number;
  grid: SlotSymbol[][];
  wins: WinGroup[];
  serverSeedHash: string;
  revealedServerSeed: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  endedAt: number;
}

interface SlotStatsState {
  rounds: SlotRoundStat[];
  lifetimeRounds: number;
  lifetimeWageredCC: string;
  lifetimePayoutCC: string;
  biggestWinCC: string;
  biggestMultiplier: number;
  /** Symbol that paid the largest multiplier in this session. */
  bestSymbol: SlotSymbol | null;
  currentStreak: number;
  highestStreak: number;
  recordRound: (round: SlotRoundStat) => void;
  reset: () => void;
}

const empty: Omit<SlotStatsState, 'recordRound' | 'reset'> = {
  rounds: [],
  lifetimeRounds: 0,
  lifetimeWageredCC: '0',
  lifetimePayoutCC: '0',
  biggestWinCC: '0',
  biggestMultiplier: 0,
  bestSymbol: null,
  currentStreak: 0,
  highestStreak: 0,
};

export const useSlotStats = create<SlotStatsState>()(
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
        // Track which symbol drove the highest-multiplier win to date.
        const topWinThisRound = [...round.wins].sort(
          (a, b) => b.multiplier - a.multiplier,
        )[0];
        const bestSymbol =
          round.multiplier === biggestMultiplier && topWinThisRound !== undefined
            ? topWinThisRound.symbol
            : prev.bestSymbol;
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
          bestSymbol,
          currentStreak,
          highestStreak,
        });
      },
      reset: () => set(empty),
    }),
    {
      name: 'crazycase.slot.stats.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
