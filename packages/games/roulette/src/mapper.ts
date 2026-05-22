import type { RouletteColor } from './types';

/**
 * CS:GO roulette wheel ordering.
 *
 * 15 slots — slot 0 is green; slots 1..14 alternate red/black in the layout
 * popularised by csgoempire / csgoroll / nearly every CS:GO site since 2016:
 *
 *   slot:  0  1  2  3  4  5  6  7  8  9 10 11 12 13 14
 *   color: G  R  B  R  B  R  B  R  B  R  B  R  B  R  B
 *
 * 7 red, 7 black, 1 green. The mapping below is the canonical industry layout
 * — visible identically on every reference site — and is the order rendered
 * on the visual strip.
 */
export const WHEEL_ORDER: readonly RouletteColor[] = [
  'green',
  'red',
  'black',
  'red',
  'black',
  'red',
  'black',
  'red',
  'black',
  'red',
  'black',
  'red',
  'black',
  'red',
  'black',
] as const;

export const WHEEL_SIZE = WHEEL_ORDER.length;

/**
 * Map an HMAC hex output to a slot index in [0, 14].
 *
 * We read the first 8 hex chars as a uint32 — 32 bits of entropy is far more
 * than the 4 bits we need for 15 buckets, so the modulo bias is negligible
 * (~5e-9). Returns both the slot index and its colour.
 */
export function rouletteRoll(rngHex: string): { slot: number; color: RouletteColor } {
  if (typeof rngHex !== 'string' || rngHex.length < 8) {
    throw new Error('rouletteRoll: rngHex must contain at least 8 characters');
  }
  const slice = rngHex.slice(0, 8);
  const n = parseInt(slice, 16);
  if (!Number.isFinite(n) || Number.isNaN(n)) {
    throw new Error(`rouletteRoll: invalid hex slice "${slice}"`);
  }
  const slot = n % WHEEL_SIZE;
  const color = WHEEL_ORDER[slot]!;
  return { slot, color };
}

/**
 * Lookup helper — colour of any slot. Throws if slot is out of bounds.
 */
export function colorAtSlot(slot: number): RouletteColor {
  if (!Number.isInteger(slot) || slot < 0 || slot >= WHEEL_SIZE) {
    throw new Error(`colorAtSlot: slot must be 0..${WHEEL_SIZE - 1}, got ${slot}`);
  }
  return WHEEL_ORDER[slot]!;
}
