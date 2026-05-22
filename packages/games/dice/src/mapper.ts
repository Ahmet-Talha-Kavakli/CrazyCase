import type { DiceDirection } from './types';

/**
 * Public constants — bounds, edge, precision. Exported so the UI, session, API
 * routes, and verifier can all speak the same language.
 */
export const DICE_HOUSE_EDGE = 0.99;
/** Lowest legal target (inclusive). Probability floor of 2% in either direction. */
export const DICE_MIN_TARGET = 2.0;
/** Highest legal target (inclusive). Probability floor of 2% in either direction. */
export const DICE_MAX_TARGET = 98.0;
/** Roll domain — uniform float in [0, DICE_RANGE). */
export const DICE_RANGE = 100.0;
/** Display precision — UI shows two decimals; engine computes at full precision. */
export const DICE_DISPLAY_DECIMALS = 2;

/**
 * Round a target value to the nearest 0.01 (the precision the slider exposes
 * to the player). Defensive: floats coming from the client can pick up drift.
 */
export function roundTarget(target: number): number {
  return Math.round(target * 100) / 100;
}

/**
 * Convert HMAC output into a uniform float in [0, 100).
 *
 * Algorithm (provably fair, Stake-compatible):
 *
 *   1. Take the first 4 bytes (uint32) of rngHex as `u32`.
 *   2. Map u32 ∈ [0, 2^32) to f ∈ [0, 1) via f = u32 / 2^32.
 *   3. Roll = f * 100, truncated to 8 fractional decimals (well below display
 *      precision — keeps the boundary comparison crisp without ever rounding
 *      against the player).
 *
 * Properties:
 *   - Uniformity: u32 is uniform over [0, 2^32), and 2^32 / 100 is irrational
 *     w.r.t. the display grid, so the (0.01)-binned roll is uniform to within
 *     a discretisation error of ~2^-32 (negligible).
 *   - Determinism: same rngHex → same roll.
 *   - Domain: 0 ≤ roll < 100 (strict upper bound; u32 maxes at 2^32 − 1).
 *
 * The verifier reproduces this exact function, byte-for-byte, from the revealed
 * server seed.
 */
export function diceRoll(rngHex: string): number {
  if (typeof rngHex !== 'string' || rngHex.length === 0 || rngHex.length % 2 !== 0) {
    throw new Error('diceRoll: rngHex must be a non-empty even-length hex string');
  }
  if (!/^[0-9a-fA-F]+$/.test(rngHex)) {
    throw new Error('diceRoll: rngHex must contain only hex characters');
  }
  if (rngHex.length < 8) {
    throw new Error('diceRoll: rngHex must contain at least 4 bytes (8 hex chars)');
  }

  // Read the first 4 bytes as a big-endian uint32.
  let u32 = 0;
  for (let i = 0; i < 4; i++) {
    const byte = parseInt(rngHex.slice(i * 2, i * 2 + 2), 16);
    u32 = u32 * 256 + byte;
  }
  // Coerce to a 32-bit unsigned integer (defensive against sign-bit weirdness).
  u32 = u32 >>> 0;

  const float01 = u32 / 0x1_0000_0000; // exact for IEEE-754 doubles.
  const roll = float01 * DICE_RANGE; // [0, 100).

  // Snap to 8 fractional decimals to make boundary comparisons deterministic
  // across runtimes (Number.toFixed varies subtly in some engines).
  return Math.floor(roll * 1e8) / 1e8;
}

/**
 * Win probability ∈ (0, 1) for a (target, direction) pair, *before* validation.
 * The engine checks bounds; this function is pure math.
 *
 *   under: roll < target           → P(win) = target / 100
 *   over:  roll > target           → P(win) = (100 - target) / 100
 *
 * The roll value is continuous (well, 32-bit discretised but that's < 0.000001%
 * granularity) so the "= target" tie case has probability ~2^-32 and is
 * conventionally treated as a loss. This is the Stake/Roobet convention.
 */
export function diceProbability(target: number, direction: DiceDirection): number {
  if (direction === 'under') return target / DICE_RANGE;
  return (DICE_RANGE - target) / DICE_RANGE;
}

/**
 * Contract multiplier for a (target, direction) pair.
 *
 *   multiplier = HOUSE_EDGE / probability
 *
 * Equivalent to the textbook 99 / probability% form. The 1% edge means the
 * expected return per CC wagered is exactly 0.99 — Stake's published RTP.
 *
 * Throws if probability is 0 (caller should have already validated bounds).
 */
export function diceMultiplier(target: number, direction: DiceDirection): number {
  const p = diceProbability(target, direction);
  if (p <= 0) {
    throw new Error(`diceMultiplier: probability must be > 0 (got target=${target}, direction=${direction})`);
  }
  return DICE_HOUSE_EDGE / p;
}

/**
 * Round a multiplier down to two decimals — same convention as crash & mines.
 * Ensures the displayed value never overstates the payout.
 */
export function floorMultiplier(m: number): number {
  return Math.floor(m * 100) / 100;
}

/**
 * Decide whether `roll` wins against `(target, direction)`.
 *
 * Boundary handling: strict inequality on both sides (the "= target" event has
 * vanishing probability; treating it as a loss keeps the multiplier formula
 * exact). This matches Stake's behaviour.
 */
export function diceIsWin(roll: number, target: number, direction: DiceDirection): boolean {
  if (direction === 'under') return roll < target;
  return roll > target;
}
