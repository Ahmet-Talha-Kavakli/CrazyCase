'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/* ─── Season metadata ────────────────────────────────────────────────── */

export const SEASON = {
  id: 1,
  name: 'Phantom Strike',
  tagline: 'CS2\'nin gölgesinde, 84 günlük av sezonu.',
  /** ms-epoch the season started. */
  startedAt: Date.parse('2026-05-26T00:00:00Z'),
  /** Total season length in days. */
  durationDays: 84,
  totalTiers: 100,
  premiumPriceUsd: 20,
} as const;

export const TOTAL_XP_PER_TIER = 5000;

/* ─── Reward dataset ─────────────────────────────────────────────────── */

export type RewardKind = 'cc' | 'case_key' | 'free_spin' | 'real_skin' | 'badge';

export interface Reward {
  kind: RewardKind;
  /** CC amount for `cc` kind; spin count or key count for others. */
  amount: number;
  /** Optional human label, used for one-off rewards (e.g. badge name). */
  label?: string;
}

export interface Tier {
  level: number; // 1..100
  free: Reward | null;
  premium: Reward | null;
  /** Visually called out — milestones (10, 25, 50, 75, 100). */
  milestone?: true;
  /** Used as the tier's hero image when present (milestones only). */
  artSlug?: string;
}

/* Build the 100-tier ladder programmatically. Pacing follows the spec:
 *   - milestone tiers at 10, 25, 50, 75, 100 get the big rewards
 *   - free track: ~3 rewards per chapter (30 total)
 *   - premium: a reward at every tier
 */
function buildTiers(): Tier[] {
  const ts: Tier[] = [];
  for (let i = 1; i <= 100; i++) {
    const milestone = i === 10 || i === 25 || i === 50 || i === 75 || i === 100;
    const chapterStart = (i - 1) % 10 === 0;
    const chapterEnd = i % 10 === 0;

    // FREE — sparse: chapter start (1, 11, 21, ..., 91), every 5th, and chapter end milestones (10/50/100)
    let free: Reward | null = null;
    if (chapterStart) free = { kind: 'cc', amount: 100 + Math.floor((i - 1) / 10) * 50 };
    else if (i % 5 === 0 && !milestone) free = { kind: 'free_spin', amount: 1 };
    else if (i === 10) free = { kind: 'case_key', amount: 1 };
    else if (i === 50) free = { kind: 'cc', amount: 2500 };
    else if (i === 100) free = { kind: 'badge', amount: 1, label: 'Phantom Founder' };

    // PREMIUM — every tier
    let premium: Reward;
    if (i === 100) premium = { kind: 'real_skin', amount: 1, label: 'Phantom Karambit' };
    else if (i === 75) premium = { kind: 'real_skin', amount: 1, label: 'Phantom Gloves' };
    else if (i === 50) premium = { kind: 'real_skin', amount: 1, label: 'Phantom Desert Eagle' };
    else if (i === 25) premium = { kind: 'case_key', amount: 5 };
    else if (i === 10) premium = { kind: 'case_key', amount: 2 };
    else if (i % 10 === 0) premium = { kind: 'cc', amount: 1500 + (i / 10) * 100 };
    else if (i % 5 === 0) premium = { kind: 'free_spin', amount: 3 };
    else if (i % 2 === 0) premium = { kind: 'cc', amount: 100 + Math.floor(i / 10) * 50 };
    else premium = { kind: 'cc', amount: 50 + Math.floor(i / 10) * 25 };

    const tier: Tier = {
      level: i,
      free,
      premium,
    };
    if (milestone) {
      tier.milestone = true;
      tier.artSlug = `bp-tier-${i === 100 ? 100 : i === 75 ? 75 : i === 50 ? 50 : i === 25 ? 25 : 10}`;
    }
    // suppress unused
    void chapterEnd;
    ts.push(tier);
  }
  return ts;
}

export const TIERS: readonly Tier[] = buildTiers();

/* ─── Store ──────────────────────────────────────────────────────────── */

export interface BPState {
  /** Total XP earned this season. */
  xp: number;
  /** Has the player bought the premium pass for this season? */
  premium: boolean;
  /** Set of tier levels already claimed (free + premium). Stored as
   *  strings because Sets don't persist cleanly. */
  claimedFree: number[];
  claimedPremium: number[];
}

interface BPApi extends BPState {
  /** Current 1-based tier index. */
  currentTier: () => number;
  /** XP toward the next tier (0..TOTAL_XP_PER_TIER). */
  tierProgress: () => { earned: number; total: number };
  /** Add XP, e.g. after a wager. */
  addXp: (n: number) => void;
  /** Claim a free reward at tier `level`. Returns the reward or null. */
  claimFree: (level: number) => Reward | null;
  /** Claim a premium reward — requires premium ownership. */
  claimPremium: (level: number) => Reward | null;
  /** Buy premium for this season. V1: instant unlock, V2: payment flow. */
  buyPremium: () => void;
  /** Dev helper. */
  resetSeason: () => void;
}

const empty: BPState = {
  xp: 0,
  premium: false,
  claimedFree: [],
  claimedPremium: [],
};

export const useBattlePass = create<BPApi>()(
  persist(
    (set, get) => ({
      ...empty,

      currentTier: () => {
        const t = Math.floor(get().xp / TOTAL_XP_PER_TIER) + 1;
        return Math.min(SEASON.totalTiers, Math.max(1, t));
      },

      tierProgress: () => {
        const earned = get().xp % TOTAL_XP_PER_TIER;
        return { earned, total: TOTAL_XP_PER_TIER };
      },

      addXp: (n) => {
        if (n <= 0) return;
        set({ xp: get().xp + n });
      },

      claimFree: (level) => {
        const tier = TIERS[level - 1];
        if (!tier || tier.free === null) return null;
        if (get().currentTier() < level) return null;
        if (get().claimedFree.includes(level)) return null;
        set({ claimedFree: [...get().claimedFree, level] });
        return tier.free;
      },

      claimPremium: (level) => {
        const tier = TIERS[level - 1];
        if (!tier || tier.premium === null) return null;
        if (!get().premium) return null;
        if (get().currentTier() < level) return null;
        if (get().claimedPremium.includes(level)) return null;
        set({ claimedPremium: [...get().claimedPremium, level] });
        return tier.premium;
      },

      buyPremium: () => {
        if (get().premium) return;
        set({ premium: true });
      },

      resetSeason: () => set(empty),
    }),
    {
      name: 'crazycase.battlepass.s1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);

/* ─── Helpers ────────────────────────────────────────────────────────── */

export function rewardSummary(r: Reward): { value: string; sub: string } {
  if (r.kind === 'cc')        return { value: `${r.amount.toLocaleString('tr-TR')} CC`, sub: 'Site içi para' };
  if (r.kind === 'case_key')  return { value: `${r.amount}× Anahtar`,                    sub: 'Bedava case açımı' };
  if (r.kind === 'free_spin') return { value: `${r.amount}× Free Spin`,                  sub: 'Crash/Dice/Mines' };
  if (r.kind === 'real_skin') return { value: r.label ?? 'CS2 Skin',                     sub: 'Gerçek Steam skini' };
  if (r.kind === 'badge')     return { value: r.label ?? 'Rozet',                        sub: 'Profil ödülü' };
  return { value: '—', sub: '' };
}

export function daysLeft(): number {
  const end = SEASON.startedAt + SEASON.durationDays * 24 * 60 * 60 * 1000;
  return Math.max(0, Math.ceil((end - Date.now()) / (24 * 60 * 60 * 1000)));
}
