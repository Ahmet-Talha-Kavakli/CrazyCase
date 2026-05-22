import { SLOT_CELLS, SLOT_REELS, SLOT_ROWS, type SlotSymbol } from './types';
import { SYMBOLS, SYMBOLS_TOTAL_WEIGHT } from './symbols';

/**
 * Slot PF mapper — deterministic 5×3 grid from HMAC entropy.
 *
 * Algorithm (provably fair):
 *
 *   We need 15 weighted draws but a single SHA-256 HMAC yields only 32 bytes.
 *   To squeeze 15 fresh draws out of that digest we read a 4-byte
 *   **sliding window** whose starting offset advances by **1 byte per cell**
 *   and wraps around the digest:
 *
 *     cell i → offset = i mod byteCount
 *     window = bytes [offset, offset+1, offset+2, offset+3]   (wrap-around)
 *
 *   For a 32-byte digest this yields 15 distinct overlapping 4-byte windows:
 *   each cell reads 3 bytes shared with its predecessor (24 bits) + 1 fresh
 *   byte (8 bits). Even with overlapping windows the uint32 → mod W mapping
 *   thoroughly decorrelates neighbour values: two windows differing by a
 *   single byte produce two uint32 values whose modular residues are
 *   effectively independent because the high byte dominates and modular
 *   reduction folds 2^32 into ~43 buckets.
 *
 *   The cell-distribution test in `mapper.test.ts` empirically confirms the
 *   per-cell weighted-symbol distribution holds to within ±0.02 over 60k
 *   cells, and the engine RTP test confirms that pairwise correlations
 *   between cells are low enough that the slot's empirical RTP tracks the
 *   theoretical RTP computed under the independence assumption.
 *
 *   The verifier replays this exact procedure, so the trajectory of cell
 *   draws is auditable bit-for-bit.
 *
 * Properties:
 *   - Determinism: same `rngHex` → identical grid.
 *   - Per-cell marginal: weighted SYMBOLS distribution.
 *
 * Output layout: `grid[col][row]` — column-first to match the reel-spin
 * animation. Row 0 is the visual *top* of the column.
 *
 * Cells are visited in column-major order so the i-th draw corresponds to
 * column `floor(i / 3)`, row `i % 3`.
 */

export function slotSpin(rngHex: string): SlotSymbol[][] {
  if (typeof rngHex !== 'string' || rngHex.length === 0 || rngHex.length % 2 !== 0) {
    throw new Error('slotSpin: rngHex must be a non-empty even-length hex string');
  }
  if (!/^[0-9a-fA-F]+$/.test(rngHex)) {
    throw new Error('slotSpin: rngHex must contain only hex characters');
  }
  const byteCount = rngHex.length / 2;
  if (byteCount < 4) {
    throw new Error(
      `slotSpin: rngHex has ${byteCount} bytes; need at least 4 bytes per cell`,
    );
  }

  const grid: SlotSymbol[][] = new Array(SLOT_REELS);
  let cell = 0;
  for (let col = 0; col < SLOT_REELS; col++) {
    const column: SlotSymbol[] = new Array(SLOT_ROWS);
    for (let row = 0; row < SLOT_ROWS; row++) {
      const offset = cell % byteCount;
      const u32 = readUint32(rngHex, offset, byteCount);
      column[row] = pickSymbol(u32 % SYMBOLS_TOTAL_WEIGHT);
      cell += 1;
    }
    grid[col] = column;
  }
  // Sanity: every cell assigned.
  if (cell !== SLOT_CELLS) {
    throw new Error(`slotSpin: expected ${SLOT_CELLS} cells, produced ${cell}`);
  }
  return grid;
}

/**
 * Read a big-endian uint32 starting at `offset`, wrapping around the digest
 * if the read would overflow. Identical helper to the one in @crazycase/game-mines
 * — duplicated here so the slot mapper has no extra cross-package coupling.
 */
function readUint32(rngHex: string, offset: number, byteCount: number): number {
  let value = 0;
  for (let k = 0; k < 4; k++) {
    const pos = (offset + k) % byteCount;
    const byte = parseInt(rngHex.slice(pos * 2, pos * 2 + 2), 16);
    value = value * 256 + byte;
  }
  return value >>> 0;
}

/**
 * Walk the SYMBOLS table with a running cumulative weight to find which
 * symbol owns `bucket` (an integer in `[0, SYMBOLS_TOTAL_WEIGHT)`).
 *
 * Exposed for tests + the verifier so the mapping is auditable in isolation.
 */
export function pickSymbol(bucket: number): SlotSymbol {
  if (!Number.isInteger(bucket) || bucket < 0 || bucket >= SYMBOLS_TOTAL_WEIGHT) {
    throw new Error(
      `pickSymbol: bucket must be an integer in [0, ${SYMBOLS_TOTAL_WEIGHT}) (got ${bucket})`,
    );
  }
  let acc = 0;
  for (const spec of SYMBOLS) {
    acc += spec.weight;
    if (bucket < acc) return spec.symbol;
  }
  // Unreachable given the bounds check above.
  throw new Error('pickSymbol: bucket out of range');
}
