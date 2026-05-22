/**
 * Crash+ (Rush) multiplier mapper.
 *
 * Crash+ is the insane.gg-branded "Rush" variant of Crash with a recognisable
 * twist: **exactly 2% of rounds crash at 1.00× immediately** (mathematical
 * instant bust). The remaining 98% use the standard provably-fair Crash curve
 * (Stake / BC.Game / Roobet) so the median crash point stays around ~2.00×.
 *
 *  - The first 13 hex characters of `rngHex` are interpreted as a 52-bit
 *    integer `h`. This gives uniform distribution over [0, 2^52).
 *  - Rush check: `h % 50 === 0` → instant 1.00× (= 1 / 50 = exactly 2%).
 *  - Otherwise the crash point is `floor((2^52 / (2^52 - h)) * 100) / 100`.
 *
 * Implementation choice (per spec): we use `h % 50 === 0` for a clean **exactly
 * 2%** Rush rate. This is intentionally different from vanilla Crash which uses
 * `h % 33 === 0` (~3% house edge instant rate). Crash+ rounds are slightly more
 * generous on the non-rushed half (no separate house edge cut on top of Rush)
 * which is the deliberate higher-variance trade-off vs vanilla Crash.
 *
 * Output is bounded at the low end at 1.00×; there is no upper bound (a single
 * round can theoretically produce arbitrarily high multipliers — they just get
 * exponentially less likely).
 */

const RUSH_DIVISOR = 50; // h % 50 === 0 → exactly 2.00% rushed rate
const E = 2 ** 52;

export interface CrashPlusPoint {
  /** Crash point in multiplier units (>= 1.00). */
  crashPoint: number;
  /** True iff this round was a Rush instant-crash (1.00×). */
  rushed: boolean;
}

export function crashPlusPoint(rngHex: string): CrashPlusPoint {
  if (rngHex.length < 13) {
    throw new Error('crashPlusPoint: rngHex must contain at least 13 characters');
  }
  const slice = rngHex.slice(0, 13);
  const h = parseInt(slice, 16);
  if (!Number.isFinite(h)) {
    throw new Error(`crashPlusPoint: invalid hex slice "${slice}"`);
  }

  if (h % RUSH_DIVISOR === 0) {
    return { crashPoint: 1.0, rushed: true };
  }

  const raw = (E / (E - h)) * 100;
  const crashPoint = Math.max(1.0, Math.floor(raw) / 100);
  return { crashPoint, rushed: false };
}

/**
 * Convenience scalar form when you only need the crash point.
 */
export function crashPlusMultiplier(rngHex: string): number {
  return crashPlusPoint(rngHex).crashPoint;
}

/**
 * Deterministic curve the UI animates while the round is running. Same curve
 * everyone watches — pure function of elapsed seconds since round start. The
 * round ends when this value reaches the crash point.
 *
 * `multiplier(0) = 1.00`, doubling roughly every 11.5s of round time.
 *
 * Kept identical to vanilla Crash so the visual feel matches and the UI math
 * stays consistent.
 */
const GROWTH_RATE = 0.06;
export function multiplierAt(elapsedSeconds: number): number {
  if (elapsedSeconds <= 0) return 1.0;
  return Math.floor(Math.exp(elapsedSeconds * GROWTH_RATE) * 100) / 100;
}

/**
 * Inverse of `multiplierAt` — how many seconds the visible multiplier needs to
 * reach a given value. Used by the engine to compute the wall-clock crash time
 * from a crash point.
 */
export function elapsedAtMultiplier(multiplier: number): number {
  if (multiplier <= 1.0) return 0;
  return Math.log(multiplier) / GROWTH_RATE;
}
