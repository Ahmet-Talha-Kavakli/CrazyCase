/**
 * Tower mapper — deterministic trap placement.
 *
 * For each row we need a uniformly random integer in [0..width). We slice
 * 4 bytes (uint32) from the HMAC output per row and take modulo width.
 * 8 rows × 4 bytes = 32 bytes — exactly the SHA-256 HMAC output size.
 */

import { bytesToInt } from './deps';
import { TOWER_DIFFICULTY_CONFIG, TOWER_HEIGHT, type TowerDifficulty } from './types';

export function towerLayout(rngHex: string, difficulty: TowerDifficulty): number[] {
  if (rngHex.length < 64) {
    throw new Error('towerLayout: rngHex must be 64 hex chars (32 bytes)');
  }
  const width = TOWER_DIFFICULTY_CONFIG[difficulty].width;
  const traps: number[] = [];
  for (let row = 0; row < TOWER_HEIGHT; row++) {
    const offset = row * 4;
    const n = bytesToInt(rngHex, offset, 4);
    traps.push(n % width);
  }
  return traps;
}
