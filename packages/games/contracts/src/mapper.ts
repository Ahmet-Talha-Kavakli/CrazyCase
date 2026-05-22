import { bytesToFloat } from './deps';
import type { SkinPoolItem } from './types';

/**
 * Deterministic outcome mapper for contracts.
 *
 * Given the HMAC-SHA256 output of (serverSeed, clientSeed, nonce) as a hex
 * string and a weighted skin pool of the target rarity tier, return the
 * winning skin. Identical inputs always produce identical winners — this is
 * what makes the round verifiable.
 *
 * The algorithm is intentionally identical in shape to caseRoll in
 * @crazycase/game-case-opening so that the public verifier can reuse a single
 * implementation across both game types. Pool order is part of the
 * verification contract — clients reproducing the outcome must walk the pool
 * in the same order the server did.
 *
 * Steps:
 *  1. Compute total weight of the pool (must be positive).
 *  2. Read the first 4 bytes of rngHex as a uniform float in [0, 1).
 *  3. Multiply by total weight to find a target on the cumulative weight axis.
 *  4. Walk the pool, accumulating weights, return the first item past target.
 */
export function contractsRoll(
  rngHex: string,
  pool: readonly SkinPoolItem[],
): SkinPoolItem {
  if (pool.length === 0) {
    throw new Error('contractsRoll: pool is empty');
  }

  let totalWeight = 0;
  for (const item of pool) {
    if (item.weight <= 0) {
      throw new Error(`contractsRoll: non-positive weight on skin "${item.skin.id}"`);
    }
    totalWeight += item.weight;
  }

  const target = bytesToFloat(rngHex, 0) * totalWeight;

  let cumulative = 0;
  for (const item of pool) {
    cumulative += item.weight;
    if (target < cumulative) {
      return item;
    }
  }

  // Floating-point tie at the very top edge — return the last item.
  return pool[pool.length - 1]!;
}
