'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

const HOURLY_REWARD_CC = 500n;
const DAILY_FREE_CASE_INTERVAL_MS = 24 * 60 * 60 * 1000;
const HOURLY_INTERVAL_MS = 60 * 60 * 1000;

export interface RewardsState {
  lastDailyClaimedAt: number;
  lastHourlyClaimedAt: number;
  dailyStreak: number;
  /** Total CC collected from rewards across all time. */
  lifetimeRewardCC: string;
}

interface RewardsAPI extends RewardsState {
  claimHourly: () => bigint | null;
  resetClaims: () => void;
  /** Returns ms until next hourly claim is available (0 = ready). */
  hourlyAvailableInMs: () => number;
  /** Returns ms until next daily claim is available (0 = ready). */
  dailyAvailableInMs: () => number;
}

const empty: RewardsState = {
  lastDailyClaimedAt: 0,
  lastHourlyClaimedAt: 0,
  dailyStreak: 0,
  lifetimeRewardCC: '0',
};

export const useRewards = create<RewardsAPI>()(
  persist(
    (set, get) => ({
      ...empty,
      claimHourly: () => {
        const now = Date.now();
        const elapsed = now - get().lastHourlyClaimedAt;
        if (elapsed < HOURLY_INTERVAL_MS) return null;
        const total = BigInt(get().lifetimeRewardCC) + HOURLY_REWARD_CC;
        set({ lastHourlyClaimedAt: now, lifetimeRewardCC: total.toString() });
        return HOURLY_REWARD_CC;
      },
      resetClaims: () => set(empty),
      hourlyAvailableInMs: () => {
        const elapsed = Date.now() - get().lastHourlyClaimedAt;
        return Math.max(0, HOURLY_INTERVAL_MS - elapsed);
      },
      dailyAvailableInMs: () => {
        const elapsed = Date.now() - get().lastDailyClaimedAt;
        return Math.max(0, DAILY_FREE_CASE_INTERVAL_MS - elapsed);
      },
    }),
    {
      name: 'crazycase.rewards.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);

export const REWARDS_CONFIG = {
  hourlyRewardCC: HOURLY_REWARD_CC,
  dailyIntervalMs: DAILY_FREE_CASE_INTERVAL_MS,
  hourlyIntervalMs: HOURLY_INTERVAL_MS,
} as const;
