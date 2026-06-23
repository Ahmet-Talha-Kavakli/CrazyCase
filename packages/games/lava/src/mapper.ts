/**
 * Lava mapper — deterministic, provably-fair turn resolution.
 *
 * Each turn produces:
 *   1. A lava cell count N ∈ [MIN_LAVA..MAX_LAVA] (1..6)
 *   2. A set of N distinct lava indices ∈ [0..7]
 *
 * Both are derived from a single HMAC-SHA256 output for that (round, turn).
 * Same (serverSeed, clientSeed, nonce) always yields the same layout — this is
 * what makes the game provably fair. The verifier package can replay any past
 * round given the revealed serverSeed.
 *
 * Multiplier formula (per turn):
 *   safeCells = BOARD_SIZE - lavaCount
 *   fair       = BOARD_SIZE / safeCells          // e.g. 8/2 = 4.00
 *   houseAdj   = fair * HOUSE_EDGE               // 4.00 * 0.97 = 3.88
 *   streakAdj  = houseAdj * (1 + STREAK_BONUS_PER_TURN * turnIndex)
 *               // turnIndex is 0-based; first turn has no streak bonus
 *   cumulative multiplier across the ladder is the product of per-turn streakAdj
 *
 * Streak bonus uncapped per the design — every consecutive survived turn adds
 * +5% to that turn's multiplier on top of the base.
 */

import { bytesToInt } from './deps';
import {
  BOARD_SIZE,
  MIN_LAVA,
  MAX_LAVA,
  HOUSE_EDGE,
  STREAK_BONUS_PER_TURN,
  type LavaLayout,
} from './types';

/**
 * Map an HMAC-SHA256 hex output (64 chars / 32 bytes) into a deterministic
 * lava layout for a single turn.
 *
 * Layout:
 *   - bytes [0..3] (uint32) → lavaCount, mapped uniformly into [MIN_LAVA..MAX_LAVA]
 *   - bytes [4..]           → Fisher-Yates shuffle source for picking lavaCount
 *                             distinct indices from [0..BOARD_SIZE)
 *
 * The shuffle uses a small PRNG seeded from the remaining bytes so we can draw
 * as many shuffle steps as needed without exhausting the 32-byte HMAC output.
 */
export function lavaLayoutFromHex(rngHex: string): LavaLayout {
  if (rngHex.length < 64) {
    throw new Error('lavaLayoutFromHex: rngHex must be 64 hex chars (32 bytes)');
  }

  const countRaw = bytesToInt(rngHex, 0, 4);
  const lavaCount = MIN_LAVA + (countRaw % (MAX_LAVA - MIN_LAVA + 1));

  // Deterministic PRNG seeded from bytes [4..32]. A 64-bit LCG works fine here;
  // we only need ~7 draws so collisions are statistically negligible.
  let stateHi = bytesToInt(rngHex, 4, 4);
  let stateLo = bytesToInt(rngHex, 8, 4);

  const draw = (): number => {
    // xorshift32 on each half, then mix — good enough for a 7-element shuffle.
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

  const cells = Array.from({ length: BOARD_SIZE }, (_, i) => i);
  for (let i = BOARD_SIZE - 1; i > 0; i--) {
    const j = draw() % (i + 1);
    const tmp = cells[i]!;
    cells[i] = cells[j]!;
    cells[j] = tmp;
  }
  const lavaCells = cells.slice(0, lavaCount).sort((a, b) => a - b);

  return { lavaCells, lavaCount };
}

/**
 * Per-turn base multiplier (without streak bonus). turnIndex is 0-based:
 *   - turnIndex 0 → first turn, no streak bonus
 *   - turnIndex k → +5% × k
 */
export function turnMultiplier(lavaCount: number, turnIndex: number): number {
  const safe = BOARD_SIZE - lavaCount;
  if (safe <= 0) {
    throw new Error('turnMultiplier: lavaCount cannot equal or exceed BOARD_SIZE');
  }
  const fair = BOARD_SIZE / safe;
  const houseAdj = fair * HOUSE_EDGE;
  const streakMul = 1 + STREAK_BONUS_PER_TURN * Math.max(0, turnIndex);
  return houseAdj * streakMul;
}

/**
 * Cumulative multiplier across a ladder of survived turns.
 * Each element of `lavaCounts` is that turn's N; turnIndex == element index.
 */
export function cumulativeMultiplier(lavaCounts: number[]): number {
  let m = 1;
  for (let i = 0; i < lavaCounts.length; i++) {
    m *= turnMultiplier(lavaCounts[i]!, i);
  }
  return Math.floor(m * 100) / 100;
}

/**
 * Possible-win for a still-active ladder if the next pick survives.
 * Useful for the "Possible win" badge in the top bar.
 */
export function possibleWinCC(
  betCC: bigint,
  survivedLavaCounts: number[],
  nextTurnLavaCount: number,
): bigint {
  const survivedMult = cumulativeMultiplier(survivedLavaCounts);
  const nextMult = turnMultiplier(nextTurnLavaCount, survivedLavaCounts.length);
  const total = survivedMult * nextMult;
  return (betCC * BigInt(Math.round(total * 100))) / 100n;
}
