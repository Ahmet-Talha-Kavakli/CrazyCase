'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/* ─── Daily login ─────────────────────────────────────────────────────── */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Rewards for each day of the 7-day streak — climbs steeply on day 7. */
export const DAILY_REWARDS_CC: readonly bigint[] = [
  10_000n,   // day 1: $100
  20_000n,   // day 2: $200
  35_000n,   // day 3: $350
  60_000n,   // day 4: $600
  100_000n,  // day 5: $1,000
  175_000n,  // day 6: $1,750
  500_000n,  // day 7: $5,000 jackpot
];

/* ─── VIP tiers (rakeback) ───────────────────────────────────────────── */

export interface VipTier {
  /** 0..9 — used as level index and ordering key. */
  level: number;
  name: string;
  /** Minimum lifetime wagered USD (in CC) to unlock this tier. */
  thresholdCC: bigint;
  /** Rakeback percent (0.5 = 0.5%). */
  rakebackPct: number;
  /** Display colour for the tier badge. */
  color: string;
}

/* Thresholds rise super-linearly; rakeback climbs from 0.5% → 12%. */
export const VIP_TIERS: readonly VipTier[] = [
  { level: 0, name: 'Bronze',     thresholdCC: 0n,            rakebackPct: 0.5, color: '#a16207' },
  { level: 1, name: 'Silver',     thresholdCC: 100_000n,      rakebackPct: 1.0, color: '#94a3b8' },
  { level: 2, name: 'Gold',       thresholdCC: 500_000n,      rakebackPct: 1.5, color: '#fbbf24' },
  { level: 3, name: 'Platinum',   thresholdCC: 2_500_000n,    rakebackPct: 2.5, color: '#e5e7eb' },
  { level: 4, name: 'Diamond',    thresholdCC: 10_000_000n,   rakebackPct: 4.0, color: '#67e8f9' },
  { level: 5, name: 'Sapphire',   thresholdCC: 25_000_000n,   rakebackPct: 5.5, color: '#60a5fa' },
  { level: 6, name: 'Ruby',       thresholdCC: 60_000_000n,   rakebackPct: 7.0, color: '#f87171' },
  { level: 7, name: 'Obsidian',   thresholdCC: 150_000_000n,  rakebackPct: 8.5, color: '#a855f7' },
  { level: 8, name: 'Mythic',     thresholdCC: 400_000_000n,  rakebackPct: 10,  color: '#34d399' },
  { level: 9, name: 'Crown',      thresholdCC: 1_000_000_000n, rakebackPct: 12, color: '#fde047' },
];

export function tierForWagered(wageredCC: bigint): VipTier {
  let current = VIP_TIERS[0]!;
  for (const t of VIP_TIERS) {
    if (wageredCC >= t.thresholdCC) current = t;
    else break;
  }
  return current;
}

export function nextTierFor(level: number): VipTier | null {
  return VIP_TIERS[level + 1] ?? null;
}

/* ─── Promo codes ────────────────────────────────────────────────────── */

export interface PromoCode {
  code: string;
  rewardCC: bigint;
  /** Optional human label. */
  label?: string;
}

/* Hardcoded valid codes. Real V2 would call an API. */
export const PROMO_CODES: readonly PromoCode[] = [
  { code: 'WELCOME',    rewardCC: 50_000n,  label: 'Hoş geldin paketi' },
  { code: 'KORAY10',    rewardCC: 25_000n,  label: 'Koray streamer kodu' },
  { code: 'CRAZY100',   rewardCC: 100_000n, label: '%100 yeni başlangıç' },
  { code: 'SKINHUNTER', rewardCC: 75_000n,  label: 'Skin avcısı paketi' },
  { code: 'JACKPOT',    rewardCC: 250_000n, label: 'Jackpot kupon' },
];

/* ─── Store ──────────────────────────────────────────────────────────── */

export interface RewardsState {
  /** ms-epoch of last successful daily claim, or 0 if never. */
  lastDailyClaimedAt: number;
  /** Current consecutive-day streak, 1..7. Resets to 0 after day 7 claim. */
  dailyStreak: number;
  /** Total lifetime wagered (sum of all bets) in CC. Drives VIP tier. */
  lifetimeWageredCC: string;
  /** Total pending rakeback ready to claim. */
  pendingRakebackCC: string;
  /** ms-epoch of last rakeback claim. */
  lastRakebackClaimedAt: number;
  /** Codes already redeemed (case-insensitive, stored uppercase). */
  redeemedCodes: string[];
  /** History of every reward ever collected. Newest first. */
  history: RewardEntry[];
}

export interface RewardEntry {
  id: string;
  kind: 'daily' | 'rakeback' | 'promo' | 'reload';
  amountCC: string;
  meta?: string;
  at: number;
}

interface RewardsAPI extends RewardsState {
  /** Index 0..6 of the day to claim today, or null if not eligible yet. */
  dailySlotAvailable: () => { index: number; rewardCC: bigint } | null;
  /** Claim today's daily. Returns the CC awarded or null if not eligible. */
  claimDaily: () => bigint | null;
  /** Record a wager (any bet) so VIP progress & rakeback accrue. */
  recordWager: (amountCC: bigint) => void;
  /** Collect pending rakeback. Returns the amount or 0n if nothing. */
  claimRakeback: () => bigint;
  /** Redeem a promo code. Returns reward or an error message. */
  redeemPromo: (code: string) => { ok: true; rewardCC: bigint; label: string } | { ok: false; reason: string };
  /** Dev helper. */
  resetAll: () => void;
}

const empty: RewardsState = {
  lastDailyClaimedAt: 0,
  dailyStreak: 0,
  lifetimeWageredCC: '0',
  pendingRakebackCC: '0',
  lastRakebackClaimedAt: 0,
  redeemedCodes: [],
  history: [],
};

/** Are two ms-timestamps within the SAME calendar day, locally? */
function sameLocalDay(a: number, b: number): boolean {
  if (a === 0 || b === 0) return false;
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

function nextDayStart(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime() + DAY_MS;
}

function uuid(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export const useRewards = create<RewardsAPI>()(
  persist(
    (set, get) => ({
      ...empty,

      dailySlotAvailable: () => {
        const { lastDailyClaimedAt, dailyStreak } = get();
        const now = Date.now();
        // Never claimed → day 1 is open
        if (lastDailyClaimedAt === 0) {
          return { index: 0, rewardCC: DAILY_REWARDS_CC[0]! };
        }
        // Already claimed today → none available
        if (sameLocalDay(lastDailyClaimedAt, now)) return null;
        // More than ~36h passed → streak broken, restart at day 1
        if (now - lastDailyClaimedAt > DAY_MS * 1.5) {
          return { index: 0, rewardCC: DAILY_REWARDS_CC[0]! };
        }
        // Continue streak. After day 7 (index 6), wrap back to day 1.
        const nextIndex = dailyStreak >= 7 ? 0 : dailyStreak; // streak=N means N already claimed
        return { index: nextIndex, rewardCC: DAILY_REWARDS_CC[nextIndex]! };
      },

      claimDaily: () => {
        const slot = get().dailySlotAvailable();
        if (!slot) return null;
        const now = Date.now();
        const wasReset = get().lastDailyClaimedAt === 0 || now - get().lastDailyClaimedAt > DAY_MS * 1.5;
        const newStreak = wasReset ? 1 : Math.min(7, get().dailyStreak + 1);
        const entry: RewardEntry = {
          id: uuid(),
          kind: 'daily',
          amountCC: slot.rewardCC.toString(),
          meta: `Gün ${slot.index + 1}`,
          at: now,
        };
        set({
          lastDailyClaimedAt: now,
          dailyStreak: newStreak === 7 && get().dailyStreak === 6 ? 0 : newStreak, // wrap after day 7
          history: [entry, ...get().history].slice(0, 50),
        });
        return slot.rewardCC;
      },

      recordWager: (amountCC) => {
        if (amountCC <= 0n) return;
        const currentTier = tierForWagered(BigInt(get().lifetimeWageredCC));
        // Rakeback accrues: amount * rakebackPct%
        const rake = (amountCC * BigInt(Math.round(currentTier.rakebackPct * 100))) / 10_000n;
        const newWagered = BigInt(get().lifetimeWageredCC) + amountCC;
        const newPending = BigInt(get().pendingRakebackCC) + rake;
        set({
          lifetimeWageredCC: newWagered.toString(),
          pendingRakebackCC: newPending.toString(),
        });
      },

      claimRakeback: () => {
        const pending = BigInt(get().pendingRakebackCC);
        if (pending <= 0n) return 0n;
        const entry: RewardEntry = {
          id: uuid(),
          kind: 'rakeback',
          amountCC: pending.toString(),
          at: Date.now(),
        };
        set({
          pendingRakebackCC: '0',
          lastRakebackClaimedAt: Date.now(),
          history: [entry, ...get().history].slice(0, 50),
        });
        return pending;
      },

      redeemPromo: (code) => {
        const norm = code.trim().toUpperCase();
        if (norm === '') return { ok: false as const, reason: 'Kod gir' };
        if (get().redeemedCodes.includes(norm)) {
          return { ok: false as const, reason: 'Bu kodu zaten kullandın' };
        }
        const promo = PROMO_CODES.find((p) => p.code === norm);
        if (!promo) return { ok: false as const, reason: 'Geçersiz kod' };
        const entry: RewardEntry = {
          id: uuid(),
          kind: 'promo',
          amountCC: promo.rewardCC.toString(),
          meta: promo.code,
          at: Date.now(),
        };
        set({
          redeemedCodes: [...get().redeemedCodes, norm],
          history: [entry, ...get().history].slice(0, 50),
        });
        return { ok: true as const, rewardCC: promo.rewardCC, label: promo.label ?? promo.code };
      },

      resetAll: () => set(empty),
    }),
    {
      name: 'crazycase.rewards.v2',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
