import { bytesToFloat } from '@crazycase/provably-fair';
import type { SkinPoolItem } from './types';

/**
 * Deterministic outcome mapper for case opening.
 *
 * Given the HMAC-SHA256 output of (serverSeed, clientSeed, nonce) as a hex string,
 * and a weighted skin pool, return which skin won. Identical inputs always
 * produce the identical winner — this is what makes the round verifiable.
 *
 * Algorithm:
 *  1. Compute total weight of the pool.
 *  2. Read the first 4 bytes of rngHex as a uniform float in [0, 1).
 *  3. Multiply by total weight to find a target on the cumulative weight axis.
 *  4. Walk the pool, accumulating weights, return the first item past the target.
 *
 * The pool order is part of the verification contract — clients reproducing the
 * outcome must walk the pool in the same order the server did. Implementations
 * (including the open-source @crazycase/verifier) must keep this consistent.
 */
export function caseRoll(rngHex: string, pool: readonly SkinPoolItem[]): SkinPoolItem {
  if (pool.length === 0) {
    throw new Error('caseRoll: pool is empty');
  }

  let totalWeight = 0;
  for (const item of pool) {
    if (item.weight <= 0) {
      throw new Error(`caseRoll: non-positive weight on skin "${item.skin.id}"`);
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
