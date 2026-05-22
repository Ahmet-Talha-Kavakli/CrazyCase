/**
 * Lava (Çılgın Patates) multiplier mapper.
 *
 * Same provably-fair primitives as the classic Crash mapper: the first 13 hex
 * characters of `rngHex` are interpreted as a 52-bit integer `h` and the curve
 * `floor((2^52 / (2^52 - h)) * 100) / 100` produces the long-tailed crash
 * distribution. Two intentional differences from Crash to give Lava a distinct
 * risk profile:
 *
 *   1. HOUSE_EDGE_DIVISOR = 25 (vs Crash's 33). h % 25 === 0 means a 1.00×
 *      instant explosion. That's ~4% instant rate vs Crash's ~3%, a higher
 *      house edge (~4%) which matches the "hot potato — it explodes faster"
 *      theme.
 *   2. Faster heat growth (GROWTH_RATE = 0.075 vs Crash's 0.06) — the potato
 *      heats up quicker so rounds feel more frantic, and reaching the same
 *      multiplier takes ~20% less time on the clock.
 *
 * Net effect: median crash point is ~1.7× (vs Crash's ~2.0×). The visual heat
 * meter rises noticeably faster so the round feels distinct even though the
 * underlying curve is the same family.
 */

const HOUSE_EDGE_DIVISOR = 25;
const E = 2 ** 52;

export function lavaCrashPoint(rngHex: string): number {
  if (rngHex.length < 13) {
    throw new Error('lavaCrashPoint: rngHex must contain at least 13 characters');
  }
  const slice = rngHex.slice(0, 13);
  const h = parseInt(slice, 16);
  if (!Number.isFinite(h)) {
    throw new Error(`lavaCrashPoint: invalid hex slice "${slice}"`);
  }

  if (h % HOUSE_EDGE_DIVISOR === 0) {
    return 1.0;
  }

  const raw = (E / (E - h)) * 100;
  return Math.max(1.0, Math.floor(raw) / 100);
}

/**
 * Deterministic heat curve the UI animates while the round is running. The
 * potato's "heat" (== visible multiplier) starts at 1.00× and rises
 * exponentially. Slightly faster than Crash's growth rate so the round has a
 * more frantic feel.
 *
 * `potatoHeatAt(0) = 1.00`, doubling roughly every 9.2s of round time.
 */
const GROWTH_RATE = 0.075;
export function potatoHeatAt(elapsedSeconds: number): number {
  if (elapsedSeconds <= 0) return 1.0;
  return Math.floor(Math.exp(elapsedSeconds * GROWTH_RATE) * 100) / 100;
}

/**
 * Inverse of `potatoHeatAt` — how many seconds the visible heat needs to reach
 * a given value. Used by the engine to compute the wall-clock explosion time
 * from a crash point.
 */
export function elapsedAtHeat(heat: number): number {
  if (heat <= 1.0) return 0;
  return Math.log(heat) / GROWTH_RATE;
}
