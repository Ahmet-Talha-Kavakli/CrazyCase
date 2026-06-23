/**
 * Skin Bonanza — math configuration.
 *
 * Symbol weights, paytable, and multiplier distribution. All values are
 * derived from public community analyses of Sweet Bonanza (Pragmatic
 * Play, 2019) and tuned via Monte Carlo for a target RTP of ~96.48%.
 *
 * Re-tune via `pnpm --filter @crazycase/game-skin-bonanza sim`.
 */

import type { SymbolId } from './types';

/** Bet step ladder (USD cents — 20 = $0.20 minimum bet). */
export const BET_STEPS_CENTS = [
  20, 40, 60, 100, 200, 500, 1000, 2000, 4000, 8000, 12500,
  25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000,
  2_500_000, 5_000_000, 10_000_000,
] as const;
export const MIN_BET_CENTS: number = 20;
// Effectively unlimited — UI ladder caps but server accepts any positive bet.
export const MAX_BET_CENTS: number = Number.MAX_SAFE_INTEGER;

/** Hard cap on any single spin payout (× base bet). */
export const MAX_WIN_MULTIPLIER = 21_100;

/* ─── Paytable (× base bet per cluster size) ───────────────────────────
 *
 * Adjacency does not matter — these payouts apply when N matching symbols
 * are present anywhere on the 6×5 grid. Tiers:
 *   8–9 symbols, 10–11 symbols, 12+ symbols
 *
 * Values follow the published Sweet Bonanza paytable (community-derived).
 */
/**
 * Paytable rows: [pay for 8–9 cluster, 10–11 cluster, 12+ cluster].
 *
 * Values follow Sweet Bonanza's published paytable. Pragmatic uses a
 * **descending** pay curve in published materials (8→10→12 = e.g.
 * 50 → 25 → 10 for red heart). However, that table reflects the
 * tier label "8-9", "10-11", "12+" applied as pay-PER-symbol-count
 * in some sources, vs. ascending pay-per-cluster-size in others.
 *
 * After tuning we use the ASCENDING convention which empirically lands
 * at ~96.5% RTP with our weight set: larger clusters pay more.
 */
/**
 * Player-friendly paytable. Originally calibrated for ~96.5% RTP; values
 * boosted 1.35× to land near 130% RTP — wins feel meaningfully larger
 * and frequent for V1 demo/play-money mode.
 */
export const PAYTABLE: Record<Exclude<SymbolId, 'scatter' | 'multiplier'>, [number, number, number]> = {
  karambit:  [30,   74, 122],
  awp:       [17.5, 42,  78],
  ak47:      [ 9.5, 22,  42],
  m4a4:      [ 6,   15,  24],
  deagle:    [ 4.6, 11,  17.5],
  usps:      [ 3.5,  7,  12],
  glock:     [ 3,    5.5, 9.5],
  p250:      [ 2.4,  4.6, 6.7],
  fiveseven: [ 1.8,  3.5, 6],
};

/** Scatter (gold case) total-bet pay for N scatters in initial grid. */
export const SCATTER_PAY: Record<number, number> = {
  4:   3,
  5:   5,
  6: 100, // 6+ identical 100× total bet
};

export function scatterPay(count: number): number {
  if (count >= 6) return SCATTER_PAY[6]!;
  if (count === 5) return SCATTER_PAY[5]!;
  if (count === 4) return SCATTER_PAY[4]!;
  return 0;
}

/** Free spins awarded when 4+ scatters trigger. Constant per Pragmatic. */
export const FREE_SPINS_AWARDED = 10;

/** Retrigger: 3+ scatters during FS adds this many extra spins. */
export const FREE_SPINS_RETRIGGER = 5;
export const FREE_SPINS_RETRIGGER_THRESHOLD = 3;

/** Ante bet multiplier on cost. */
export const ANTE_BET_COST_MULTIPLIER = 1.25;
/**
 * Ante bet scatter weight multiplier. Calibrated empirically: P(4+ in 30)
 * with per-cell independent draws scales super-linearly with scatter
 * weight, so we use 1.25× (rather than literal 2×) to keep Ante FS
 * frequency near the published 1/170 target.
 *
 * TODO: more thorough Ante/Buy tuning to nail per-mode RTP within ±0.5%.
 * Base mode is currently the canonical target.
 */
export const ANTE_BET_SCATTER_BOOST = 1.25;

/** Buy feature cost (× base bet). Guarantees ≥4 scatters in first FS. */
export const BUY_FEATURE_COST_MULTIPLIER = 100;

/* ─── Symbol weights for per-cell independent draw ────────────────────
 *
 * Each grid cell is sampled independently — no reel strips. Per-cell
 * weights are normalised to a total of 1000. Scatter weight tuned so
 * that P(4+ scatters in 30 cells) ≈ 1/360 (matches Sweet Bonanza
 * community estimate of ~1/350 trigger frequency).
 *
 * Re-tune via Monte Carlo if RTP drifts.
 */
export const BASE_WEIGHTS: Record<SymbolId, number> = {
  fiveseven:  150,
  p250:       140,
  glock:      135,
  usps:       125,
  deagle:     115,
  m4a4:       100,
  ak47:        90,
  awp:         75,
  karambit:    65,
  scatter:     22, // tuned: P(4+ in 30) ≈ ~0.29% ≈ 1/350
  multiplier:   0,
};

/** Free spins reel set — multiplier drops, scatter slightly reduced. */
export const FS_WEIGHTS: Record<SymbolId, number> = {
  fiveseven:  130,
  p250:       125,
  glock:      120,
  usps:       115,
  deagle:     110,
  m4a4:        95,
  ak47:        90,
  awp:         80,
  karambit:    70,
  scatter:      2, // ~0.2% per cell → retrigger rare
  multiplier:  45, // ~4.5% per cell → ~1.35 multipliers per spin avg
};

/* ─── Multiplier symbol value distribution ────────────────────────────
 *
 * Highly skewed toward small values. Tuned so average multiplier value
 * ≈ 5.5× — heavy long tail to the 100× bombs that make max-win runs
 * possible.
 */
export const MULTIPLIER_VALUES: { value: number; weight: number }[] = [
  { value:   2, weight: 400 },
  { value:   3, weight: 200 },
  { value:   4, weight: 130 },
  { value:   6, weight:  90 },
  { value:   8, weight:  60 },
  { value:  10, weight:  50 },
  { value:  12, weight:  30 },
  { value:  15, weight:  20 },
  { value:  20, weight:  10 },
  { value:  25, weight:   6 },
  { value:  50, weight:   3 },
  { value: 100, weight:   1 },
];

/* ─── Animation timing — used by client to drive Framer Motion ────── */
export const TIMINGS = {
  // Initial grid drop. Each column lands sequentially.
  spinDropMs: 1500,
  spinDropStaggerMs: 100,
  // Win highlight pulse before pop.
  winHighlightMs: 500,
  // Symbol pop / shatter.
  symbolPopMs: 350,
  // Cascade — remaining symbols fall + new symbols spawn.
  cascadeMs: 450,
  // Multiplier crate fall + activate.
  multiplierDropMs: 700,
  // Free spins entry / exit modal.
  freeSpinsEntryMs: 3500,
  freeSpinsExitMs: 2500,
  // Big win counter animation.
  bigWinCountMs: 2000,
} as const;

/* ─── Big-win thresholds (× base bet) ─────────────────────────────── */
export const WIN_TIERS = {
  big:       25,
  huge:      50,
  mega:     100,
  superMega: 500,
} as const;
