import { SEED_CASES } from '@crazycase/game-case-opening';
import type { SkinItem, SkinRarity } from './deps';
import { RARITY_CHAIN } from './rarity-chain';
import type { SkinPoolItem } from './types';

/**
 * Build the union of all skins of each rarity across the seed case catalogue.
 *
 * Each unique skin (by id) appears exactly once per rarity bucket so a player
 * cannot bias the outcome by virtue of which case originally dropped a given
 * skin. All entries get equal weight (= 1) — V1 deliberately keeps the
 * distribution flat across the target tier rather than copying CS:GO's
 * collection-weighting heuristic, which would require carrying through the
 * source-case metadata for every input skin.
 *
 * Order is deterministic (insertion order across SEED_CASES, then pool order).
 * This is part of the verification contract: the verifier reproduces the
 * outcome by walking SEED_CASES in the same order the server did.
 */
export function buildSeedPoolsByRarity(): Readonly<Record<SkinRarity, readonly SkinPoolItem[]>> {
  const acc: Record<SkinRarity, Map<string, SkinItem>> = {
    consumer: new Map(),
    industrial: new Map(),
    milspec: new Map(),
    restricted: new Map(),
    classified: new Map(),
    covert: new Map(),
    contraband: new Map(),
  };

  for (const c of SEED_CASES) {
    for (const entry of c.pool) {
      const bucket = acc[entry.skin.rarity];
      if (!bucket.has(entry.skin.id)) {
        bucket.set(entry.skin.id, entry.skin);
      }
    }
  }

  const out: Record<SkinRarity, readonly SkinPoolItem[]> = {
    consumer: [],
    industrial: [],
    milspec: [],
    restricted: [],
    classified: [],
    covert: [],
    contraband: [],
  };
  for (const rarity of RARITY_CHAIN) {
    out[rarity] = Array.from(acc[rarity].values()).map((skin) => ({
      skin,
      weight: 1,
    }));
  }
  return out;
}

/**
 * Memoised seed pool snapshot. The seed catalogue is module-scoped and never
 * mutates at runtime, so it is safe to compute once on first access.
 */
let CACHED: Readonly<Record<SkinRarity, readonly SkinPoolItem[]>> | null = null;
export function seedPoolsByRarity(): Readonly<Record<SkinRarity, readonly SkinPoolItem[]>> {
  if (CACHED === null) CACHED = buildSeedPoolsByRarity();
  return CACHED;
}
