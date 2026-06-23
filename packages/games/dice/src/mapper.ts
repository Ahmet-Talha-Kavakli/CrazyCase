/**
 * Dice mapper — turn an HMAC-SHA256 hex output into a uniform integer in [1, 6].
 *
 * We take 8 bytes (53 bits) of the HMAC, convert to a uniform float in [0, 1),
 * then multiply by 6 and floor + 1 → integer in [1, 6].
 */

import { bytesToInt } from './deps';

/** Returns an integer roll in [1, 6]. */
export function diceRoll(rngHex: string): number {
  if (rngHex.length < 16) {
    throw new Error('diceRoll: rngHex must contain at least 16 hex chars (8 bytes)');
  }
  const hi = bytesToInt(rngHex, 0, 4);
  const lo = bytesToInt(rngHex, 4, 4);
  // 53-bit safe int: top 21 bits of hi + all 32 bits of lo.
  const value = (hi & 0x1f_ff_ff) * 0x1_0000_0000 + lo;
  const uniform = value / 0x20_0000_0000_0000; // [0, 1)
  return Math.floor(uniform * 6) + 1; // [1, 6]
}

/** No-op for the new engine — kept so callers don't break. The roll is already
 *  an integer 1..6, no display transform needed. */
export function diceRollDisplay(roll: number): number {
  return roll;
}
