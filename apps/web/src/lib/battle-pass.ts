'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export type BattlePassRewardKind = 'cc' | 'case' | 'skin' | 'badge' | 'multiplier-boost';

export interface BattlePassReward {
  kind: BattlePassRewardKind;
  label: string;
  /** CC amount when kind === 'cc'; multiplier boost % when kind === 'multiplier-boost'. */
  amount?: number;
}

export interface BattlePassTier {
  level: number;
  xpRequired: number;
  freeReward: BattlePassReward | null;
  premiumReward: BattlePassReward;
}

/**
 * Battle Pass — V1 is a free-only track of 30 tiers. The premium track is shown
 * for parity with industry sites but locked until V2.
 *
 * XP is awarded for every CC wagered, with a 1 CC = 1 XP rule. We don't store
 * an authoritative XP counter server-side yet — we derive it from total wagered
 * in the wallet history (see profile-derived.ts). The store here just tracks
 * which tiers the user has CLAIMED so we don't double-credit rewards.
 */

interface BattlePassState {
  claimedTiers: number[]; // levels the user has claimed
  premium: boolean;
  seasonId: string;
  claimTier: (level: number, reward: BattlePassReward) => boolean;
  reset: () => void;
}

const CURRENT_SEASON_ID = 'season-1-genesis';

export const useBattlePass = create<BattlePassState>()(
  persist(
    (set, get) => ({
      claimedTiers: [],
      premium: false,
      seasonId: CURRENT_SEASON_ID,
      claimTier: (level) => {
        const state = get();
        if (state.claimedTiers.includes(level)) return false;
        set({ claimedTiers: [...state.claimedTiers, level] });
        return true;
      },
      reset: () => set({ claimedTiers: [], premium: false, seasonId: CURRENT_SEASON_ID }),
    }),
    {
      name: 'crazycase.battle-pass.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);

/**
 * 30-tier ladder. XP requirement scales gently so the first ~10 tiers feel quick
 * and the last 10 take real engagement.
 */
function tier(
  level: number,
  freeReward: BattlePassReward | null,
  premiumReward: BattlePassReward,
): BattlePassTier {
  // Cumulative XP: roughly 1k for tier 1, 50k for tier 30
  const xp = Math.round(500 * (level + Math.pow(level, 1.6) * 0.4));
  return { level, xpRequired: xp, freeReward, premiumReward };
}

export const BATTLE_PASS_TIERS: readonly BattlePassTier[] = [
  tier(1, { kind: 'cc', label: '+250 CC', amount: 250 }, { kind: 'cc', label: '+1.000 CC', amount: 1000 }),
  tier(2, null, { kind: 'cc', label: '+1.500 CC', amount: 1500 }),
  tier(3, { kind: 'cc', label: '+500 CC', amount: 500 }, { kind: 'case', label: 'Starter Blue Case' }),
  tier(4, null, { kind: 'badge', label: '"Yeni Yıldız" rozeti' }),
  tier(5, { kind: 'case', label: 'Starter Blue Case' }, { kind: 'cc', label: '+5.000 CC', amount: 5000 }),
  tier(6, null, { kind: 'multiplier-boost', label: '%5 Crash boost (1 saat)', amount: 5 }),
  tier(7, { kind: 'cc', label: '+1.000 CC', amount: 1000 }, { kind: 'cc', label: '+5.000 CC', amount: 5000 }),
  tier(8, null, { kind: 'case', label: 'Crimson Vault' }),
  tier(9, { kind: 'cc', label: '+2.000 CC', amount: 2000 }, { kind: 'cc', label: '+10.000 CC', amount: 10000 }),
  tier(10, { kind: 'case', label: 'Crimson Vault' }, { kind: 'skin', label: 'AK-47 | Redline (FT)' }),
  tier(11, null, { kind: 'cc', label: '+15.000 CC', amount: 15000 }),
  tier(12, { kind: 'cc', label: '+3.000 CC', amount: 3000 }, { kind: 'multiplier-boost', label: '%10 boost (1 saat)', amount: 10 }),
  tier(13, null, { kind: 'case', label: 'Crimson Vault ×2' }),
  tier(14, { kind: 'cc', label: '+4.000 CC', amount: 4000 }, { kind: 'cc', label: '+20.000 CC', amount: 20000 }),
  tier(15, { kind: 'badge', label: '"Yarı Yol" rozeti' }, { kind: 'skin', label: 'AWP | Asiimov (FT)' }),
  tier(16, null, { kind: 'cc', label: '+25.000 CC', amount: 25000 }),
  tier(17, { kind: 'cc', label: '+5.000 CC', amount: 5000 }, { kind: 'case', label: 'Platinum Elite' }),
  tier(18, null, { kind: 'multiplier-boost', label: '%15 boost (2 saat)', amount: 15 }),
  tier(19, { kind: 'cc', label: '+6.000 CC', amount: 6000 }, { kind: 'cc', label: '+30.000 CC', amount: 30000 }),
  tier(20, { kind: 'case', label: 'Platinum Elite' }, { kind: 'skin', label: 'M4A1-S | Hyper Beast (FT)' }),
  tier(21, null, { kind: 'cc', label: '+40.000 CC', amount: 40000 }),
  tier(22, { kind: 'cc', label: '+8.000 CC', amount: 8000 }, { kind: 'multiplier-boost', label: '%20 boost (2 saat)', amount: 20 }),
  tier(23, null, { kind: 'case', label: 'Platinum Elite ×2' }),
  tier(24, { kind: 'cc', label: '+10.000 CC', amount: 10000 }, { kind: 'cc', label: '+50.000 CC', amount: 50000 }),
  tier(25, { kind: 'badge', label: '"Veteran" rozeti' }, { kind: 'skin', label: 'AK-47 | Vulcan (MW)' }),
  tier(26, null, { kind: 'cc', label: '+60.000 CC', amount: 60000 }),
  tier(27, { kind: 'cc', label: '+12.000 CC', amount: 12000 }, { kind: 'case', label: 'Platinum Elite ×3' }),
  tier(28, null, { kind: 'multiplier-boost', label: '%30 boost (3 saat)', amount: 30 }),
  tier(29, { kind: 'cc', label: '+15.000 CC', amount: 15000 }, { kind: 'cc', label: '+80.000 CC', amount: 80000 }),
  tier(30, { kind: 'case', label: 'Platinum Elite' }, { kind: 'skin', label: '★ Karambit | Fade (FN)' }),
];

export const BATTLE_PASS_SEASON = {
  id: CURRENT_SEASON_ID,
  name: 'Genesis',
  number: 1,
  /** ISO start/end dates for the season. Approximate, V1 just shows them. */
  startsAt: '2026-05-01',
  endsAt: '2026-07-31',
} as const;

export function levelFromXp(xp: number): { level: number; intoLevel: number; toNext: number } {
  let level = 0;
  for (let i = 0; i < BATTLE_PASS_TIERS.length; i++) {
    if (xp >= BATTLE_PASS_TIERS[i]!.xpRequired) level = i + 1;
    else break;
  }
  const current = level > 0 ? BATTLE_PASS_TIERS[level - 1]!.xpRequired : 0;
  const next = level < BATTLE_PASS_TIERS.length ? BATTLE_PASS_TIERS[level]!.xpRequired : current;
  return {
    level,
    intoLevel: xp - current,
    toNext: Math.max(1, next - current),
  };
}
