import { bytesToFloat } from '@crazycase/provably-fair';

/**
 * House edge applied to the fair odds. The fair (zero-edge) probability of
 * upgrading source → target is `source / target`. With an edge of `e`, the
 * player's actual probability is `(source / target) * e`. A 0.85 value means
 * the house keeps 15% of the expected value over the long run.
 */
export const UPGRADER_HOUSE_EDGE = 0.85;

/**
 * Absolute cap on success probability. Without this, picking a target that
 * costs *less than* the source (rejected by validation, but defence in depth)
 * or hitting floating-point >1.0 could feed the dial a roll of 1.0 = certain
 * win. Capping at 0.95 keeps the round honest and the UI predictable.
 */
export const UPGRADER_MAX_PROBABILITY = 0.95;

/**
 * Deterministic uniform roll for upgrader.
 *
 * Given an HMAC-SHA256 hex string (output of `computeHMAC(serverSeed, clientSeed, nonce)`),
 * return a uniform float in [0, 1). Win condition is `upgraderRoll < probability`.
 *
 * Implementation: same `bytesToFloat` primitive used by every other game so
 * verifiers can reuse a single helper. Reads bytes 0..3 of the digest.
 */
export function upgraderRoll(rngHex: string): number {
  return bytesToFloat(rngHex, 0);
}

/**
 * Success probability for upgrading a `sourceCC` skin into a `targetCC` skin.
 *
 *   p = (source / target) * houseEdge,  clamped to [0, maxProb].
 *
 * Inputs that fail validation (target ≤ source, non-positive prices) return 0
 * — the engine treats this as "no valid upgrade" and never wins.
 *
 * `bigint` inputs are converted via Number; CC is integer cents so this is
 * lossless for any realistic price (< 2^53).
 */
export function probabilityForUpgrade(
  sourceCC: bigint,
  targetCC: bigint,
  houseEdge: number = UPGRADER_HOUSE_EDGE,
  maxProb: number = UPGRADER_MAX_PROBABILITY,
): number {
  if (sourceCC <= 0n || targetCC <= 0n) return 0;
  // Upgrader rule: target must be more valuable than source.
  if (targetCC <= sourceCC) return 0;
  if (houseEdge <= 0 || houseEdge > 1) return 0;

  const source = Number(sourceCC);
  const target = Number(targetCC);
  const fair = source / target;
  const withEdge = fair * houseEdge;
  if (!Number.isFinite(withEdge) || withEdge <= 0) return 0;
  return Math.min(withEdge, maxProb);
}

/**
 * Displayed multiplier — target / source as a plain ratio. Independent of
 * houseEdge: this is the "if you win, you got X×" headline. NaN-safe.
 */
export function multiplierForUpgrade(sourceCC: bigint, targetCC: bigint): number {
  if (sourceCC <= 0n) return 0;
  return Number(targetCC) / Number(sourceCC);
}
