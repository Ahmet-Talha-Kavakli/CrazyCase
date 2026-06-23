import 'server-only';
import { getSupabaseAdmin } from './supabase-admin';
import { loadSkinPool } from './skin-pool';
import type { UpgraderPoolItem } from './upgrader-pool.generated';

/**
 * Shared helpers for skin-mode games.
 *
 * The pattern is identical across dice / mines / tower / crash / roulette /
 * lava: the player picks one inventory skin as their wager, the game engine
 * computes a CC payout, and on a win we credit a random skin from the live
 * pool whose price is within ±15% of the payout value (with a fallback to
 * the nearest-priced skin if no match exists).
 *
 * This module is the single source of truth for those primitives so the per-
 * game routes stay tiny.
 */

export class SkinModeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SkinModeError';
  }
}

interface SourceSkin {
  id: string;
  skinId: string;
  valueCC: bigint;
}

/**
 * Load the player's source skin, asserting ownership and `available` status.
 * Does NOT consume it — call `consumeSourceSkin` after the round is staked.
 */
export async function loadSourceSkin(
  userId: string,
  sourceInventoryId: string,
): Promise<SourceSkin> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('user_inventory')
    .select('id, skin_id, current_value_cc, status')
    .eq('id', sourceInventoryId)
    .eq('user_id', userId)
    .eq('status', 'available')
    .single();
  if (error || !data) {
    throw new SkinModeError('Kaynak skin envanterde bulunamadı');
  }
  return {
    id: data.id as string,
    skinId: data.skin_id as string,
    valueCC: BigInt(data.current_value_cc as number),
  };
}

/**
 * Consume the source skin atomically. Conditional DELETE on
 * `status='available'` is our race-safe lock — racing routes can't double-
 * spend the same row.
 *
 * The DB enum only has `available` / `sold`, so we DELETE rather than mark
 * consumed. The settlement bet row carries the source skin id in its
 * payload, so audit is intact.
 */
export async function consumeSourceSkin(
  userId: string,
  sourceInventoryId: string,
  betRef: string,
): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('user_inventory')
    .delete()
    .eq('id', sourceInventoryId)
    .eq('user_id', userId)
    .eq('status', 'available')
    .select('id')
    .single();
  if (error || !data) {
    throw new SkinModeError('Kaynak skin bu sırada kullanıldı, tekrar dene');
  }
  void betRef; // reserved for future audit trail tagging
}

export interface CreditedSkin {
  id: string;
  inventoryId: string;
  name: string;
  imageUrl: string;
  rarity: string;
  priceCC: bigint;
}

/**
 * Pick a random skin from the live pool whose price sits within ±15% of the
 * target payout, then insert it into `user_inventory` as the player's prize.
 *
 * Fallback hierarchy:
 *   1. Tight band (±15%) — random pick (the default; surprise factor)
 *   2. Loose band (±30%) — random pick
 *   3. Nearest single skin by absolute price gap
 *
 * Returns `null` if no skin could be found at all (extremely rare; only when
 * the pool is empty, which means the cron didn't seed it).
 */
export async function creditRandomSkinForPayout(
  userId: string,
  payoutCC: bigint,
  source: 'dice' | 'mines' | 'tower' | 'crash' | 'roulette' | 'lava',
  sourceRef: string,
): Promise<CreditedSkin | null> {
  if (payoutCC <= 0n) return null;
  const pool = await loadSkinPool();
  if (pool.length === 0) return null;

  const target = Number(payoutCC);
  let candidates: UpgraderPoolItem[] = pool.filter((it) => {
    return it.priceCC >= target * 0.85 && it.priceCC <= target * 1.15;
  });
  if (candidates.length === 0) {
    candidates = pool.filter((it) => {
      return it.priceCC >= target * 0.70 && it.priceCC <= target * 1.30;
    });
  }
  let picked: UpgraderPoolItem;
  if (candidates.length > 0) {
    picked = candidates[Math.floor(Math.random() * candidates.length)]!;
  } else {
    // Nearest by absolute gap. Pool is already sorted asc by price.
    picked = pool[0]!;
    let bestGap = Math.abs(pool[0]!.priceCC - target);
    for (const it of pool) {
      const gap = Math.abs(it.priceCC - target);
      if (gap < bestGap) {
        bestGap = gap;
        picked = it;
      }
    }
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('user_inventory')
    .insert({
      user_id: userId,
      skin_id: picked.id,
      acquired_price_cc: picked.priceCC,
      current_value_cc: picked.priceCC,
      source,
      source_ref: sourceRef,
      status: 'available',
    })
    .select('id')
    .single();
  if (error || !data) {
    throw new SkinModeError(`Skin payout insert failed: ${error?.message ?? 'no row'}`);
  }

  return {
    id: picked.id,
    inventoryId: data.id as string,
    name: picked.displayName,
    imageUrl: picked.image,
    rarity: picked.rarity,
    priceCC: BigInt(picked.priceCC),
  };
}
