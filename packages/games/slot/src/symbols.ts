import type { SlotSymbol } from './types';

/**
 * Symbol catalogue with weight (sampling probability) and tiered payout table.
 *
 * Sampling model (PF mapper): each of the 15 grid cells is drawn independently
 * from this weighted distribution. With independent draws the *count* of any
 * single symbol on the grid is Binomial(15, p) where p = weight / Σweights.
 *
 * Payout model: scattered pays. A group of `count` matching cells pays the
 * multiplier from `payouts` whose key is the largest threshold ≤ count. The
 * thresholds are inclusive — `payouts[8]` covers counts 8 & 9 unless a 9-entry
 * exists, and so on. We pin 8 (minimum), 10 and 12 as canonical breakpoints to
 * mirror the Sweet Bonanza ladder.
 *
 * Calibration: weights and payouts are jointly tuned so total RTP lands in
 * the [0.95, 0.98] window. `expectedSlotRTP()` in this file computes the
 * theoretical value; the test suite asserts it (and confirms via simulation).
 *
 * Rarity tiers:
 *   - common  (red, blue, green)            — high weight, low multipliers
 *   - mid     (yellow, purple, pink)        — medium weight & multipliers
 *   - rare    (star, crown)                 — low weight, large multipliers
 */

export interface SymbolSpec {
  symbol: SlotSymbol;
  /** Relative sampling weight. Probabilities = weight / SYMBOLS_TOTAL_WEIGHT. */
  weight: number;
  /**
   * Payout table keyed by *threshold count*. Lookup uses the largest threshold
   * ≤ the actual count. Every spec defines at least `8` (the minimum payable
   * count). Multipliers are flat numbers; payout = floor(bet × multiplier).
   */
  payouts: Readonly<Record<number, number>>;
  /** UI rarity label for grouping / colour grammar. */
  rarity: 'common' | 'mid' | 'rare';
}

/**
 * Order matters: this is the canonical iteration order used by the PF mapper
 * (when interpreting the weighted draw) and by win detection (which iterates
 * common → rare so UI lists rarer wins last). DO NOT REORDER without
 * updating both consumers + tests.
 */
export const SYMBOLS: readonly SymbolSpec[] = [
  {
    symbol: 'red',
    weight: 8,
    rarity: 'common',
    payouts: { 8: 100, 10: 300, 12: 1500 },
  },
  {
    symbol: 'blue',
    weight: 8,
    rarity: 'common',
    payouts: { 8: 125, 10: 375, 12: 1900 },
  },
  {
    symbol: 'green',
    weight: 7,
    rarity: 'common',
    payouts: { 8: 160, 10: 480, 12: 2400 },
  },
  {
    symbol: 'yellow',
    weight: 6,
    rarity: 'mid',
    payouts: { 8: 220, 10: 660, 12: 3300 },
  },
  {
    symbol: 'purple',
    weight: 5,
    rarity: 'mid',
    payouts: { 8: 320, 10: 1000, 12: 5000 },
  },
  {
    symbol: 'pink',
    weight: 4,
    rarity: 'mid',
    payouts: { 8: 560, 10: 1700, 12: 8500 },
  },
  {
    symbol: 'star',
    weight: 3,
    rarity: 'rare',
    payouts: { 8: 1500, 10: 4500, 12: 18000 },
  },
  {
    symbol: 'crown',
    weight: 2,
    rarity: 'rare',
    payouts: { 8: 5000, 10: 15000, 12: 75000 },
  },
] as const;

export const SYMBOLS_TOTAL_WEIGHT: number = SYMBOLS.reduce((s, e) => s + e.weight, 0);

/** Minimum count of matching cells that earns a payout. Spec: 8. */
export const MIN_WIN_COUNT = 8;

/** Quick lookup by symbol identifier. */
const BY_SYMBOL: Readonly<Record<SlotSymbol, SymbolSpec>> = (() => {
  const map: Partial<Record<SlotSymbol, SymbolSpec>> = {};
  for (const spec of SYMBOLS) map[spec.symbol] = spec;
  return map as Readonly<Record<SlotSymbol, SymbolSpec>>;
})();

/**
 * Look up a symbol's full spec. Throws on unknown symbols so callers cannot
 * silently propagate an undefined.
 */
export function symbolSpec(symbol: SlotSymbol): SymbolSpec {
  const spec = BY_SYMBOL[symbol];
  if (spec === undefined) throw new Error(`symbolSpec: unknown symbol "${symbol}"`);
  return spec;
}

/**
 * Multiplier paid for `count` matching cells of `symbol`. Returns 0 when count
 * is below the minimum threshold for the symbol.
 *
 * Uses "largest threshold ≤ count" semantics so a partial ladder
 * (e.g. {8, 10, 12}) covers every count from 8 through 15.
 */
export function symbolMultiplier(symbol: SlotSymbol, count: number): number {
  if (!Number.isFinite(count) || count < MIN_WIN_COUNT) return 0;
  const spec = symbolSpec(symbol);
  const thresholds = Object.keys(spec.payouts)
    .map((k) => Number(k))
    .filter((n) => Number.isInteger(n) && n <= count)
    .sort((a, b) => b - a);
  const best = thresholds[0];
  if (best === undefined) return 0;
  return spec.payouts[best] ?? 0;
}

/**
 * Theoretical RTP of the slot game, computed from the symbol distribution and
 * payout table — *not* simulated. Sums Σ over symbols, Σ over counts 8..15 of
 *
 *   P(Binomial(15, p_s) = k) × multiplier(s, k)
 *
 * The simulation test in symbols.test.ts confirms it within ±0.02 over a 20k
 * sample so any future weight/payout tweak gets noticed.
 */
export function expectedSlotRTP(cellCount = 15): number {
  let rtp = 0;
  for (const spec of SYMBOLS) {
    const p = spec.weight / SYMBOLS_TOTAL_WEIGHT;
    for (let k = MIN_WIN_COUNT; k <= cellCount; k++) {
      const mult = symbolMultiplier(spec.symbol, k);
      if (mult <= 0) continue;
      rtp += binomialPMF(cellCount, k, p) * mult;
    }
  }
  return rtp;
}

/** Binomial coefficient C(n, k), integer arithmetic. */
function binomial(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  const kk = Math.min(k, n - k);
  let c = 1;
  for (let i = 0; i < kk; i++) c = (c * (n - i)) / (i + 1);
  return c;
}

function binomialPMF(n: number, k: number, p: number): number {
  return binomial(n, k) * Math.pow(p, k) * Math.pow(1 - p, n - k);
}
