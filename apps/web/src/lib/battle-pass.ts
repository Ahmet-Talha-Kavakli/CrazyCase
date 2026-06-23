'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { formatUsd } from '@/lib/format';

export type BattlePassRewardKind = 'cc' | 'case' | 'skin' | 'badge' | 'multiplier-boost';

export interface BattlePassReward {
  kind: BattlePassRewardKind;
  label: string;
  /** Cent amount when kind === 'cc'; multiplier boost % when kind === 'multiplier-boost'. */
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
 * XP is awarded for every cent wagered (1 cent = 1 XP). We don't store an
 * authoritative XP counter server-side yet — we derive it from total wagered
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

function ccReward(cents: number): BattlePassReward {
  return { kind: 'cc', label: `+${formatUsd(BigInt(cents))}`, amount: cents };
}

export const BATTLE_PASS_TIERS: readonly BattlePassTier[] = [
  tier(1, ccReward(250), ccReward(1000)),
  tier(2, null, ccReward(1500)),
  tier(3, ccReward(500), { kind: 'case', label: 'Starter Blue Case' }),
  tier(4, null, { kind: 'badge', label: '"Yeni Yıldız" rozeti' }),
  tier(5, { kind: 'case', label: 'Starter Blue Case' }, ccReward(5000)),
  tier(6, null, { kind: 'multiplier-boost', label: '%5 Crash boost (1 saat)', amount: 5 }),
  tier(7, ccReward(1000), ccReward(5000)),
  tier(8, null, { kind: 'case', label: 'Crimson Vault' }),
  tier(9, ccReward(2000), ccReward(10000)),
  tier(10, { kind: 'case', label: 'Crimson Vault' }, { kind: 'skin', label: 'AK-47 | Redline (FT)' }),
  tier(11, null, ccReward(15000)),
  tier(12, ccReward(3000), { kind: 'multiplier-boost', label: '%10 boost (1 saat)', amount: 10 }),
  tier(13, null, { kind: 'case', label: 'Crimson Vault ×2' }),
  tier(14, ccReward(4000), ccReward(20000)),
  tier(15, { kind: 'badge', label: '"Yarı Yol" rozeti' }, { kind: 'skin', label: 'AWP | Asiimov (FT)' }),
  tier(16, null, ccReward(25000)),
  tier(17, ccReward(5000), { kind: 'case', label: 'Platinum Elite' }),
  tier(18, null, { kind: 'multiplier-boost', label: '%15 boost (2 saat)', amount: 15 }),
  tier(19, ccReward(6000), ccReward(30000)),
  tier(20, { kind: 'case', label: 'Platinum Elite' }, { kind: 'skin', label: 'M4A1-S | Hyper Beast (FT)' }),
  tier(21, null, ccReward(40000)),
  tier(22, ccReward(8000), { kind: 'multiplier-boost', label: '%20 boost (2 saat)', amount: 20 }),
  tier(23, null, { kind: 'case', label: 'Platinum Elite ×2' }),
  tier(24, ccReward(10000), ccReward(50000)),
  tier(25, { kind: 'badge', label: '"Veteran" rozeti' }, { kind: 'skin', label: 'AK-47 | Vulcan (MW)' }),
  tier(26, null, ccReward(60000)),
  tier(27, ccReward(12000), { kind: 'case', label: 'Platinum Elite ×3' }),
  tier(28, null, { kind: 'multiplier-boost', label: '%30 boost (3 saat)', amount: 30 }),
  tier(29, ccReward(15000), ccReward(80000)),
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
