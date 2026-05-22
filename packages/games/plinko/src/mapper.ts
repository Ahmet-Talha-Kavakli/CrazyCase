import type { PlinkoRows, PlinkoStep } from './types';

/**
 * Plinko PF mapper — deterministic path from HMAC entropy.
 *
 * Algorithm (provably fair):
 *
 *   For each of the `rows` peg layers we need a single Left/Right bit. We walk
 *   the HMAC output byte-by-byte: byte i provides 8 bits, MSB-first; bit value
 *   0 → 'L', 1 → 'R'. This consumes ceil(rows / 8) bytes. SHA-256 HMAC yields
 *   32 bytes (256 bits) so even 16 rows use only the first 2 bytes, leaving
 *   the rest of the digest as audit padding.
 *
 *   We do NOT use a float-in-[0,1) per peg (that would waste 31 bits each)
 *   because:
 *     1. Verification is simpler — anyone can replay the bit walk by eye.
 *     2. Identical to Stake's published Plinko verifier.
 *     3. Per-bit cost: one parse, one mask. Trivial.
 *
 *   The chosen direction translates to a horizontal step at the peg below. The
 *   final bucket index = count of 'R' steps in `path`, equivalently the sum of
 *   the bit values, equivalently Σ b_i for the consumed bits.
 *
 * Properties:
 *   - Determinism: same (rngHex, rows) → identical path & bucket.
 *   - Uniformity: each bit is independent uniform Bernoulli(0.5) given uniform
 *     SHA-256 output, so the bucket distribution is C(rows, k) / 2^rows
 *     (verified in mapper.test.ts).
 *
 * The same `plinkoPath` is exposed publicly so the verifier (browser) can
 * recompute the path from the revealed server seed.
 */

/**
 * Walk the HMAC bytes to produce the bounce path for one round.
 *
 * @param rngHex  Hex-encoded HMAC output. Must be even-length, hex only,
 *                non-empty, and contain at least `ceil(rows / 8)` bytes.
 * @param rows    Plinko peg-row count (8 | 12 | 16). We accept any integer ≥ 1
 *                for tests; production callers pass a `PlinkoRows` literal.
 */
export function plinkoPath(rngHex: string, rows: PlinkoRows | number): PlinkoStep[] {
  if (!Number.isInteger(rows) || rows < 1) {
    throw new Error(`plinkoPath: rows must be a positive integer (got ${rows})`);
  }
  if (typeof rngHex !== 'string' || rngHex.length === 0 || rngHex.length % 2 !== 0) {
    throw new Error('plinkoPath: rngHex must be a non-empty even-length hex string');
  }
  if (!/^[0-9a-fA-F]+$/.test(rngHex)) {
    throw new Error('plinkoPath: rngHex must contain only hex characters');
  }

  const byteCount = rngHex.length / 2;
  const requiredBytes = Math.ceil(rows / 8);
  if (byteCount < requiredBytes) {
    throw new Error(
      `plinkoPath: rngHex has ${byteCount} bytes; need at least ${requiredBytes} for ${rows} rows`,
    );
  }

  const steps: PlinkoStep[] = new Array(rows);
  for (let i = 0; i < rows; i++) {
    const byteIndex = Math.floor(i / 8);
    const bitIndex = 7 - (i % 8); // MSB-first within each byte
    const byte = parseInt(rngHex.slice(byteIndex * 2, byteIndex * 2 + 2), 16);
    const bit = (byte >> bitIndex) & 1;
    steps[i] = bit === 1 ? 'R' : 'L';
  }
  return steps;
}

/**
 * Convenience: count rightward steps, which is the final bucket index in
 * [0, rows]. Pure for unit tests + UI replay.
 */
export function plinkoBucketFromPath(path: readonly PlinkoStep[]): number {
  let r = 0;
  for (const step of path) {
    if (step === 'R') r += 1;
  }
  return r;
}
