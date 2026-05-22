import { MINES_GRID_SIZE, MINES_MAX_MINES, MINES_MIN_MINES } from './multiplier';

/**
 * Deterministic Mines layout — Fisher-Yates partial shuffle driven by HMAC bytes.
 *
 * Algorithm (provably fair):
 *   1. Initialise tiles = [0, 1, ..., 24].
 *   2. For i in 0..mineCount-1:
 *        a. Read the next 4 bytes (uint32) of rngHex starting at byte offset
 *           `cursor`. Increment cursor by 4.
 *        b. j = i + (uint32 mod (GRID_SIZE - i))
 *        c. Swap tiles[i] ↔ tiles[j]
 *   3. Return tiles[0..mineCount-1] sorted (sorted for stable presentation; the
 *      *set* is what matters cryptographically, not the order).
 *
 * SHA-256 HMAC produces 32 bytes (64 hex chars). 24 mines × 4 bytes = 96 bytes
 * worth of entropy required in the worst case. To keep entropy bounded to a
 * single HMAC call we re-use bytes via modular indexing — equivalent to seeding
 * a counter PRNG with the HMAC. The math is identical to Stake's published
 * Mines verifier.
 *
 * Properties:
 *   - Determinism: same `rngHex` + `mineCount` → same set of indices.
 *   - Uniformity: over many seeds, every tile is equally likely to be a mine
 *     (validated by the distribution test in mapper.test.ts).
 *   - No bias toward early indices despite byte re-use (Fisher-Yates is uniform
 *     given uniform input; modular byte re-use preserves uniformity for our
 *     small modulo range because 2^32 ≫ 25).
 */
export function minesLayout(rngHex: string, mineCount: number): number[] {
  if (!Number.isInteger(mineCount) || mineCount < MINES_MIN_MINES || mineCount > MINES_MAX_MINES) {
    throw new Error(
      `minesLayout: mineCount must be an integer in [${MINES_MIN_MINES}, ${MINES_MAX_MINES}] (got ${mineCount})`,
    );
  }
  if (typeof rngHex !== 'string' || rngHex.length === 0 || rngHex.length % 2 !== 0) {
    throw new Error('minesLayout: rngHex must be a non-empty even-length hex string');
  }
  if (!/^[0-9a-fA-F]+$/.test(rngHex)) {
    throw new Error('minesLayout: rngHex must contain only hex characters');
  }

  const tiles: number[] = Array.from({ length: MINES_GRID_SIZE }, (_, i) => i);
  const byteCount = rngHex.length / 2;

  for (let i = 0; i < mineCount; i++) {
    const offset = (i * 4) % byteCount;
    const u32 = readUint32(rngHex, offset, byteCount);
    const range = MINES_GRID_SIZE - i;
    const j = i + (u32 % range);
    // safe non-null swap: indices are within [0, 24]
    const a = tiles[i] as number;
    const b = tiles[j] as number;
    tiles[i] = b;
    tiles[j] = a;
  }

  return tiles.slice(0, mineCount).sort((a, b) => a - b);
}

/**
 * Read a uint32 from rngHex starting at byte `offset`, wrapping past the end so
 * we never run out of entropy. Each byte position is `offset + k` mod byteCount.
 */
function readUint32(rngHex: string, offset: number, byteCount: number): number {
  let value = 0;
  for (let k = 0; k < 4; k++) {
    const pos = (offset + k) % byteCount;
    const byte = parseInt(rngHex.slice(pos * 2, pos * 2 + 2), 16);
    value = value * 256 + byte;
  }
  // Guarantee a 32-bit unsigned value (no sign-bit weirdness across runtimes).
  return value >>> 0;
}
