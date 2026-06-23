/**
 * Contracts mapper.
 *
 * Step 1: Compute the output value band from `inputValueCC` and difficulty:
 *           [minMultiplier × input, maxMultiplier × input]
 *         The house edge is applied to the mean expected output (handled at
 *         the pool-construction stage by the server — we just sample uniformly
 *         from the bracket, the bias lives in the weights).
 *
 * Step 2: Filter the candidate pool to skins whose price sits inside the band.
 *         If no skins match, fall back to the closest single skin by price.
 *
 * Step 3: Weighted-random pick using the first 4 bytes of HMAC as a uniform
 *         float in [0, 1) (identical algorithm to case-opening, so the
 *         open-source verifier needs no extra logic).
 */

import { bytesToFloat } from './deps';
import {
  CONTRACT_DIFFICULTY_CONFIG,
  type ContractDifficulty,
  type ContractPoolItem,
} from './types';

export interface OutputBand {
  minCC: bigint;
  maxCC: bigint;
}

/** Compute the [min, max] output band for an input total + difficulty. */
export function outputBand(inputCC: bigint, difficulty: ContractDifficulty): OutputBand {
  const cfg = CONTRACT_DIFFICULTY_CONFIG[difficulty];
  // House-edge bias: shave the upper bound a bit so the expected value sits
  // below input × ((min + max) / 2). We bake it into max to avoid a separate
  // mean calculation — keeps the verifier simple.
  const minCC = BigInt(Math.floor(Number(inputCC) * cfg.minMultiplier));
  const maxCCRaw = Number(inputCC) * cfg.maxMultiplier * cfg.houseEdge;
  const maxCC = BigInt(Math.floor(maxCCRaw));
  // Guard: max must be ≥ min by at least 1 CC for the band to be valid.
  return { minCC, maxCC: maxCC > minCC ? maxCC : minCC + 1n };
}

/** Filter a candidate pool to items whose price sits inside the output band. */
export function filterPool(
  candidates: readonly ContractPoolItem[],
  band: OutputBand,
): ContractPoolItem[] {
  const inBand = candidates.filter(
    (c) => c.skin.priceCC >= band.minCC && c.skin.priceCC <= band.maxCC,
  );
  if (inBand.length > 0) return inBand;
  // Fallback: closest single skin by price (defensive for tiny pools).
  let closest: ContractPoolItem | null = null;
  let closestGap = Number.POSITIVE_INFINITY;
  for (const c of candidates) {
    const gap = Math.abs(Number(c.skin.priceCC) - Number(band.minCC));
    if (gap < closestGap) {
      closestGap = gap;
      closest = c;
    }
  }
  return closest === null ? [] : [closest];
}

/**
 * Weighted-random pick. Uses the same algorithm as case-opening: read a
 * uniform float from the HMAC, multiply by total weight, walk the cumulative
 * axis until the target is exceeded.
 */
export function contractRoll(
  rngHex: string,
  pool: readonly ContractPoolItem[],
): ContractPoolItem {
  if (pool.length === 0) {
    throw new Error('contractRoll: pool is empty');
  }
  let totalWeight = 0;
  for (const item of pool) {
    if (item.weight <= 0) {
      throw new Error(`contractRoll: non-positive weight on skin "${item.skin.id}"`);
    }
    totalWeight += item.weight;
  }
  const uniform = bytesToFloat(rngHex, 0);
  const target = uniform * totalWeight;
  let cumulative = 0;
  for (const item of pool) {
    cumulative += item.weight;
    if (cumulative > target) return item;
  }
  // Float rounding guard — return last item.
  return pool[pool.length - 1]!;
}
