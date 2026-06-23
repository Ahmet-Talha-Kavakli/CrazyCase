import 'server-only';
import { getSupabaseAdmin } from './supabase-admin';
import type { UpgraderPoolItem, UpgraderRarity } from './upgrader-pool.generated';
import { RARITY_META } from './upgrader-pool.generated';

/**
 * Live skin pool, backed by the `public.skins` table.
 *
 * Replaces the static UPGRADER_POOL (140 curated rows) with the full ~15k
 * tradable catalogue synced nightly from ByMykeL/CSGO-API. Both upgrader and
 * contracts read from this loader so they share a single source of truth.
 *
 * The DB row shape is mapped onto UpgraderPoolItem so downstream code (game
 * engines, carousel UI, skin tiles) keeps working without changes.
 */

const POOL_CACHE_TTL_MS = 5 * 60 * 1000;

interface PoolCache {
  items: UpgraderPoolItem[];
  byId: Map<string, UpgraderPoolItem>;
  loadedAt: number;
}

// Cache key bumped to invalidate any stale upgrader-pool snapshots left over
// from the static-array implementation.
const globalForPool = globalThis as unknown as { __livePoolV1?: PoolCache };

/** Map DB rarity string onto the UpgraderRarity enum used by UI components. */
function mapRarity(raw: string | null): UpgraderRarity {
  const r = String(raw ?? '').toLowerCase();
  if (r.includes('milspec') || r.includes('mil-spec') || r.includes('industrial') || r.includes('consumer')) return 'milspec';
  if (r.includes('restricted')) return 'restricted';
  if (r.includes('classified')) return 'classified';
  if (r.includes('covert')) return 'covert';
  return 'milspec';
}

/** Knives and gloves don't sit in skin_rarity — they're identified by category. */
function rarityFromCategory(category: string | null, baseRarity: string | null): UpgraderRarity {
  const c = String(category ?? '').toLowerCase();
  if (c === 'knife') return 'knife';
  if (c === 'glove' || c === 'gloves') return 'glove';
  return mapRarity(baseRarity);
}

interface SkinRow {
  id: string;
  external_id: string;
  name: string;
  weapon: string | null;
  finish: string | null;
  category: string;
  rarity: string;
  price_cc: number;
  image_url: string | null;
}

function rowToPoolItem(row: SkinRow): UpgraderPoolItem | null {
  if (!row.image_url || row.price_cc <= 0) return null;
  return {
    id: row.external_id,
    hashName: row.name,
    displayName: row.name,
    rarity: rarityFromCategory(row.category, row.rarity),
    priceCC: row.price_cc,
    image: row.image_url,
    nameColor: null,
    steamSellListings: null,
  };
}

export async function loadSkinPool(): Promise<UpgraderPoolItem[]> {
  const cached = globalForPool.__livePoolV1;
  if (cached && Date.now() - cached.loadedAt < POOL_CACHE_TTL_MS) {
    return cached.items;
  }
  const supabase = getSupabaseAdmin();
  const PAGE = 1000;
  const all: SkinRow[] = [];
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from('skins')
      .select('id, external_id, name, weapon, finish, category, rarity, price_cc, image_url')
      .eq('is_tradable', true)
      .eq('is_active', true)
      .gt('price_cc', 10)
      .order('price_cc', { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`skin pool load failed: ${error.message}`);
    const rows = (data ?? []) as SkinRow[];
    all.push(...rows);
    if (rows.length < PAGE) break;
    from += PAGE;
    if (from >= 25000) break;
  }

  const items: UpgraderPoolItem[] = [];
  for (const r of all) {
    const it = rowToPoolItem(r);
    if (it !== null) items.push(it);
  }
  const byId = new Map(items.map((it) => [it.id, it] as const));
  globalForPool.__livePoolV1 = { items, byId, loadedAt: Date.now() };
  return items;
}

/** Synchronous lookup — must be called after `loadSkinPool()` has populated the cache. */
export function poolItemSync(id: string): UpgraderPoolItem | undefined {
  return globalForPool.__livePoolV1?.byId.get(id);
}

/** Async lookup — ensures the cache is warm. */
export async function poolItem(id: string): Promise<UpgraderPoolItem | undefined> {
  await loadSkinPool();
  return globalForPool.__livePoolV1?.byId.get(id);
}

export { RARITY_META };
export type { UpgraderPoolItem, UpgraderRarity };
