import type { WheelColor } from './types';

/**
 * Wheel of Fortune segment layout.
 *
 * 30 segments distributed as:
 *   - 18 yellow (60.00%) — 2× payout
 *   -  8 red    (26.67%) — 5× payout
 *   -  3 blue   (10.00%) — 10× payout
 *   -  1 gold   ( 3.33%) — 50× payout
 *
 * Layout is interleaved so the rare colours are spread evenly around the
 * wheel — gold sits opposite the 0 index, and red/blue alternate between
 * yellow runs. This mirrors the canonical Stake / CSGOEmpire visual layout
 * and is also what the verifier consumes for client-side reproduction.
 *
 *   idx:  0  1  2  3  4  5  6  7  8  9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29
 *   col:  Y  R  Y  Y  Y  R  Y  B  Y  Y  R  Y  R  Y  R  G  Y  R  Y  Y  Y  B  Y  R  Y  Y  Y  B  Y  R
 *
 * Counts validated by the mapper.test.ts distribution test.
 */
export const WHEEL_SEGMENTS: readonly WheelColor[] = [
  'yellow', // 0
  'red',    // 1
  'yellow', // 2
  'yellow', // 3
  'yellow', // 4
  'red',    // 5
  'yellow', // 6
  'blue',   // 7
  'yellow', // 8
  'yellow', // 9
  'red',    // 10
  'yellow', // 11
  'red',    // 12
  'yellow', // 13
  'red',    // 14
  'gold',   // 15
  'yellow', // 16
  'red',    // 17
  'yellow', // 18
  'yellow', // 19
  'yellow', // 20
  'blue',   // 21
  'yellow', // 22
  'red',    // 23
  'yellow', // 24
  'yellow', // 25
  'yellow', // 26
  'blue',   // 27
  'yellow', // 28
  'red',    // 29
] as const;

export const WHEEL_SIZE = WHEEL_SEGMENTS.length;

/**
 * Map an HMAC hex output to a segment index in [0, 29].
 *
 * We read the first 8 hex chars as a uint32 — 32 bits of entropy is far more
 * than the ~5 bits we need for 30 buckets, so the modulo bias is negligible
 * (~2e-8 over a full uint32 range). Returns both the segment index and its
 * colour.
 */
export function wheelRoll(rngHex: string): { segment: number; color: WheelColor } {
  if (typeof rngHex !== 'string' || rngHex.length < 8) {
    throw new Error('wheelRoll: rngHex must contain at least 8 characters');
  }
  const slice = rngHex.slice(0, 8);
  const n = parseInt(slice, 16);
  if (!Number.isFinite(n) || Number.isNaN(n)) {
    throw new Error(`wheelRoll: invalid hex slice "${slice}"`);
  }
  const segment = n % WHEEL_SIZE;
  const color = WHEEL_SEGMENTS[segment]!;
  return { segment, color };
}

/**
 * Lookup helper — colour of any segment. Throws if segment is out of bounds.
 */
export function colorAtSegment(segment: number): WheelColor {
  if (!Number.isInteger(segment) || segment < 0 || segment >= WHEEL_SIZE) {
    throw new Error(`colorAtSegment: segment must be 0..${WHEEL_SIZE - 1}, got ${segment}`);
  }
  return WHEEL_SEGMENTS[segment]!;
}
