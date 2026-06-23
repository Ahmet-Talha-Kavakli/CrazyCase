/**
 * Deterministic RNG helpers for Skin Bonanza.
 *
 * Provably-fair callers seed an HMAC stream and feed it to `weightedPick`;
 * test/sim callers can use `mulberry32` for fast deterministic Monte Carlo.
 */

import type { SymbolId } from './types';

/** Pick a key from a weight map proportional to its weight. */
export function weightedPick<K extends string>(
  weights: Record<K, number>,
  rand: number,
): K {
  let total = 0;
  for (const w of Object.values<number>(weights)) total += w;
  const target = rand * total;
  let acc = 0;
  for (const [k, w] of Object.entries(weights) as [K, number][]) {
    acc += w;
    if (target < acc) return k;
  }
  // Fallback for floating-point edge case.
  return Object.keys(weights)[0]! as K;
}

/** Pick a value from a {value, weight}[] list. */
export function weightedValue<T>(items: { value: T; weight: number }[], rand: number): T {
  let total = 0;
  for (const i of items) total += i.weight;
  const target = rand * total;
  let acc = 0;
  for (const i of items) {
    acc += i.weight;
    if (target < acc) return i.value;
  }
  return items[items.length - 1]!.value;
}

/** Fast deterministic PRNG for tests and Monte Carlo. */
export function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Cryptographic random for production server-side use. */
export function cryptoRng(): () => number {
  return () => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0]! / 4294967296;
  };
}

/** Seed each symbol weights argument with the right symbol type. */
export type WeightMap = Record<SymbolId, number>;
