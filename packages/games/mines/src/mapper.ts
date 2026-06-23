/**
 * Mines mapper — deterministic, provably-fair mine placement on n×n grids.
 *
 * Takes a single HMAC-SHA256 hex output and produces `mineCount` distinct tile
 * indices in [0..n²), Fisher-Yates shuffled from a PRNG seeded by the HMAC.
 */

import { bytesToInt } from './deps';
import { maxMinesFor, tileCount, type MinesGridSize } from './types';

export function minesLayout(
  rngHex: string,
  mineCount: number,
  gridSize: MinesGridSize,
): number[] {
  if (rngHex.length < 64) {
    throw new Error('minesLayout: rngHex must be 64 hex chars (32 bytes)');
  }
  const T = tileCount(gridSize);
  const maxMines = maxMinesFor(gridSize);
  if (!Number.isInteger(mineCount) || mineCount < 1 || mineCount > maxMines) {
    throw new Error(`minesLayout: mineCount must be in [1, ${maxMines}] for ${gridSize}×${gridSize}`);
  }

  let stateHi = bytesToInt(rngHex, 0, 4) || 0x9e3779b9;
  let stateLo = bytesToInt(rngHex, 4, 4) || 0x243f6a88;

  const draw = (): number => {
    stateHi ^= stateHi << 13;
    stateHi ^= stateHi >>> 17;
    stateHi ^= stateHi << 5;
    stateHi >>>= 0;
    stateLo ^= stateLo << 11;
    stateLo ^= stateLo >>> 19;
    stateLo ^= stateLo << 8;
    stateLo >>>= 0;
    return (stateHi ^ stateLo) >>> 0;
  };

  for (let off = 8; off + 4 <= 32; off += 4) {
    const chunk = bytesToInt(rngHex, off, 4);
    stateHi = (stateHi ^ chunk) >>> 0;
    stateLo = (stateLo + chunk) >>> 0;
    draw();
  }

  const cells = Array.from({ length: T }, (_, i) => i);
  for (let i = T - 1; i > 0; i--) {
    const j = draw() % (i + 1);
    const tmp = cells[i]!;
    cells[i] = cells[j]!;
    cells[j] = tmp;
  }
  return cells.slice(0, mineCount).sort((a, b) => a - b);
}
