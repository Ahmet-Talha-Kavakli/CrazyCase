import type { CC } from './deps';

/**
 * Slot is a single-player, on-demand spin in the spirit of Pragmatic's
 * "Sweet Bonanza" — a 5-reel × 3-row grid (15 visible cells) where each cell
 * is rolled independently and **scattered pays** resolve wins.
 *
 *   - Each cell shows one of 8 distinct symbols.
 *   - "Scattered pays" means a win is any N or more of the same symbol
 *     anywhere on the grid (no paylines). Industry standard for cluster /
 *     scatter slots — Sweet Bonanza, Gates of Olympus, Sugar Rush.
 *   - The payout table per symbol is keyed by match count tiers (e.g.
 *     8+, 10+, 12+) and grows monotonically with both count and rarity.
 *
 * Engine is fully stateless: given the seeds + bet → returns the entire
 * resolved grid, the detected win groups, the aggregate multiplier and the
 * CC payout so the client can animate the reels deterministically and
 * verify the outcome independently against the server seed.
 */

/**
 * Canonical symbol identifiers. Ordered from common (lowest payout) to rare
 * (highest payout). Aesthetic mapping (gradient + icon) lives in the UI.
 */
export type SlotSymbol =
  | 'red'
  | 'blue'
  | 'green'
  | 'yellow'
  | 'purple'
  | 'pink'
  | 'star'
  | 'crown';

export interface SlotInput {
  /** Wager in CC. */
  betCC: CC;
}

/**
 * One detected matching group within a settled grid. A group lists every cell
 * position (column × row) holding that symbol when its count crossed the
 * minimum payout threshold.
 */
export interface WinGroup {
  symbol: SlotSymbol;
  /** Number of matched cells; always ≥ minCountForPayout(symbol). */
  count: number;
  /** Per-cell tuples [col, row] for the matched cells (0-indexed). */
  positions: ReadonlyArray<readonly [number, number]>;
  /** Per-group multiplier from the symbol's payout table. */
  multiplier: number;
}

export interface SlotResult {
  /**
   * Settled grid: 5 columns × 3 rows. Indexed as `grid[col][row]`.
   *
   * The column-first shape lines up with the reel animation — each column is
   * one reel that scrolls vertically independently of its neighbours.
   */
  grid: SlotSymbol[][];
  /** All matching groups (≥ minimum count) in symbol-rarity order. */
  wins: WinGroup[];
  /** Sum of every group's multiplier — what the bet is paid at. */
  totalMultiplier: number;
  /** Final payout in CC: floor(betCC × totalMultiplier). */
  payoutCC: CC;
}

/** 5 × 3 grid geometry, frozen for IDE narrowing. */
export const SLOT_REELS = 5 as const;
export const SLOT_ROWS = 3 as const;
export const SLOT_CELLS = SLOT_REELS * SLOT_ROWS;
