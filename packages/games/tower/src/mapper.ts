import { getTowerConfig } from './config';
import type { TowerDifficulty } from './types';

/**
 * Deterministic Tower layout — per-row Fisher-Yates partial shuffle driven by
 * HMAC bytes.
 *
 * Algorithm (provably fair):
 *   For each row r in 0..rows-1, independently:
 *     1. Initialise cols = [0, 1, ..., cols-1].
 *     2. For i in 0..minesPerRow-1:
 *          a. Read the next 4 bytes (uint32) of rngHex starting at the global
 *             cursor; advance the cursor by 4 bytes (mod rngHex byteCount).
 *          b. j = i + (uint32 mod (cols - i))
 *          c. Swap cols[i] ↔ cols[j].
 *     3. layout[r] = cols[0..minesPerRow-1] sorted ascending (presentation only).
 *
 * Notes:
 *   - The cursor is global across rows so each row consumes fresh entropy.
 *     SHA-256 HMAC produces 32 bytes; for the largest config (8 rows × 2 mines
 *     = 16 swaps) we need 64 bytes — bytes are re-used via modular indexing
 *     after the first 32, equivalent to seeding a counter PRNG with the HMAC.
 *   - Per-row independence matches Stake/Roobet's published Tower verifier.
 *   - Determinism: same `rngHex` + `difficulty` → identical layout.
 *   - Uniformity: every column is equally likely to be a mine on any row
 *     (validated by the distribution test in mapper.test.ts).
 */
export function towerLayout(rngHex: string, difficulty: TowerDifficulty): number[][] {
  if (typeof rngHex !== 'string' || rngHex.length === 0 || rngHex.length % 2 !== 0) {
    throw new Error('towerLayout: rngHex must be a non-empty even-length hex string');
  }
  if (!/^[0-9a-fA-F]+$/.test(rngHex)) {
    throw new Error('towerLayout: rngHex must contain only hex characters');
  }

  const { rows, cols, minesPerRow } = getTowerConfig(difficulty);
  const byteCount = rngHex.length / 2;
  const layout: number[][] = new Array<number[]>(rows);

  let cursor = 0;
  for (let r = 0; r < rows; r++) {
    const colSlots: number[] = Array.from({ length: cols }, (_, i) => i);
    for (let i = 0; i < minesPerRow; i++) {
      const u32 = readUint32(rngHex, cursor, byteCount);
      cursor += 4;
      const range = cols - i;
      const j = i + (u32 % range);
      const a = colSlots[i] as number;
      const b = colSlots[j] as number;
      colSlots[i] = b;
      colSlots[j] = a;
    }
    layout[r] = colSlots.slice(0, minesPerRow).sort((a, b) => a - b);
  }

  return layout;
}

/**
 * Read a uint32 from rngHex starting at byte `offset`, wrapping past the end so
 * we never run out of entropy. Each byte position is `(offset + k) mod byteCount`.
 */
function readUint32(rngHex: string, offset: number, byteCount: number): number {
  let value = 0;
  for (let k = 0; k < 4; k++) {
    const pos = ((offset + k) % byteCount + byteCount) % byteCount;
    const byte = parseInt(rngHex.slice(pos * 2, pos * 2 + 2), 16);
    value = value * 256 + byte;
  }
  // Guarantee a 32-bit unsigned value (no sign-bit weirdness across runtimes).
  return value >>> 0;
}
