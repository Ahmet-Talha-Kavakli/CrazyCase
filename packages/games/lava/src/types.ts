import type { CC } from '@crazycase/core';

export const BOARD_SIZE = 8;
export const MIN_LAVA = 1;
export const MAX_LAVA = 6;
export const HOUSE_EDGE = 0.97;
export const STREAK_BONUS_PER_TURN = 0.05;

export interface LavaLayout {
  /** Indices [0..7] that are lava this turn. Length is between MIN_LAVA and MAX_LAVA. */
  lavaCells: number[];
  /** Number of lava cells this turn (= lavaCells.length). */
  lavaCount: number;
}

export interface LavaPick {
  /** Cell index [0..7] the player bet on this turn. */
  cellIndex: number;
  /** Wager in CC for this run — fixed when the ladder started. */
  betCC: CC;
}

export interface LavaInput {
  betCC: CC;
  cellIndex: number;
}

export interface LavaTurnResult {
  layout: LavaLayout;
  survived: boolean;
  /** Multiplier applied this turn (cumulative, including streak bonus). */
  multiplier: number;
}
