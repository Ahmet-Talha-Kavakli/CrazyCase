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
 * `multiplier(0) = 1.00`, doubling roughly every 11.5s of round time.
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
