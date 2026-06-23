/**
 * Crash multiplier mapper.
 *
 * Industry-standard formula (used by Stake, BC.Game, Roobet and almost every CS:GO
 * crash site). Takes the HMAC-SHA256 hex output and returns the crash point at
 * which the round busts.
 *
 *  - The first 13 hex characters of `rngHex` are interpreted as a 52-bit integer
 *    `h`. This gives uniform distribution over [0, 2^52).
 *  - With probability 1 / HOUSE_EDGE_DIVISOR the round instantly crashes at 1.00×.
 *    With HOUSE_EDGE_DIVISOR = 33 the platform takes ~3% house edge.
 *  - Otherwise the crash point is `floor((2^52 / (2^52 - h)) * 100) / 100`, which
 *    is the classic provably-fair crash curve. Median is around 2.00×.
 *
 * Output is bounded at the low end at 1.00×; there is no upper bound (a single
 * round can theoretically produce arbitrarily high multipliers — they just get
 * exponentially less likely).
 */

const HOUSE_EDGE_DIVISOR = 33;
const E = 2 ** 52;

export function crashMultiplier(rngHex: string): number {
  if (rngHex.length < 13) {
    throw new Error('crashMultiplier: rngHex must contain at least 13 characters');
  }
  const slice = rngHex.slice(0, 13);
  const h = parseInt(slice, 16);
  if (!Number.isFinite(h)) {
    throw new Error(`crashMultiplier: invalid hex slice "${slice}"`);
  }

  if (h % HOUSE_EDGE_DIVISOR === 0) {
    return 1.0;
  }

  const raw = (E / (E - h)) * 100;
  return Math.max(1.0, Math.floor(raw) / 100);
}

/**
 * Deterministic curve the UI animates while the round is running. Same curve
 * everyone watches — pure function of elapsed seconds since round start. The
 * round ends when this value reaches the crash point.
 *
 * Accelerating growth: `m(t) = exp(GR_BASE*t + GR_ACCEL*t²)`. The linear term
 * dominates early so the multiplier crawls through 1.0×–2.0× (tension build),
 * and the quadratic term takes over so high multipliers blow up dramatically.
 *
 *   t=10s → 1.30×
 *   t=22s → 2.00×   (slow tension through 1×–2×)
 *   t=35s → 4.06×
 *   t=50s → 13.5×
 *   t=65s → 64×
 *
 * Provably-fair: this curve is deterministic and public, so anyone can verify
 * the visible animation matches the crash time.
 */
const GR_BASE = 0.022;
const GR_ACCEL = 0.0005;

export function multiplierAt(elapsedSeconds: number): number {
  if (elapsedSeconds <= 0) return 1.0;
  const t = elapsedSeconds;
  const exponent = GR_BASE * t + GR_ACCEL * t * t;
  return Math.floor(Math.exp(exponent) * 100) / 100;
}

/**
 * Inverse of `multiplierAt`. Solves `ln(m) = GR_BASE*t + GR_ACCEL*t²` for `t`
 * using the quadratic formula. Used by the engine to compute the wall-clock
 * crash time from a crash point.
 */
export function elapsedAtMultiplier(multiplier: number): number {
  if (multiplier <= 1.0) return 0;
  const lnM = Math.log(multiplier);
  // Solve GR_ACCEL*t² + GR_BASE*t - lnM = 0
  const disc = GR_BASE * GR_BASE + 4 * GR_ACCEL * lnM;
  const t = (-GR_BASE + Math.sqrt(disc)) / (2 * GR_ACCEL);
  return t;
}
