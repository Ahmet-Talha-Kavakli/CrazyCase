/**
 * Skin Bonanza — types
 *
 * 6×5 cluster-pays slot. CS2 skin themed reskin of Pragmatic Play's
 * Sweet Bonanza mechanic. Adjacency does NOT matter — 8+ of the same
 * symbol anywhere on the grid pays. After a win, those symbols are
 * removed and remaining tiles tumble down; fresh tiles fall from the top.
 * The chain ends when a tumble produces no further wins.
 *
 * Free spins (triggered by 4+ scatters) introduce a Multiplier symbol
 * which drops only during the bonus round, persists until the bonus
 * ends, and applies its summed value to total spin win at the end.
 */

export const COLS = 6;
export const ROWS = 5;
export const CELLS = COLS * ROWS; // 30
export const MIN_CLUSTER = 8;

/** Symbol identifiers. Order matters for serialization (compact grid). */
export const SYMBOL_IDS = [
  'fiveseven', // 0 — lowest
  'p250',      // 1
  'glock',     // 2
  'usps',      // 3
  'deagle',    // 4 — last "low" tier
  'm4a4',      // 5 — first "high" tier
  'ak47',      // 6
  'awp',       // 7
  'karambit',  // 8 — highest
  'scatter',   // 9 — case (free spins trigger)
  'multiplier',// 10 — sticker capsule, free spins only
] as const;

export type SymbolId = typeof SYMBOL_IDS[number];

export const SCATTER: SymbolId = 'scatter';
export const MULTIPLIER: SymbolId = 'multiplier';

/** A grid is a column-major 2D array: grid[col][row]. */
export type Grid = SymbolId[][];

export interface MultiplierTile {
  col: number;
  row: number;
  value: number; // 2..100
}

export interface ClusterWin {
  symbol: SymbolId;
  count: number;
  positions: { col: number; row: number }[];
  /** Pay multiple of base bet for this cluster (no global multiplier applied). */
  payMultiple: number;
}

export interface TumbleStep {
  /** Wins triggered on this step (before symbols are removed). */
  wins: ClusterWin[];
  /** Cells removed by this step (union of all win positions). */
  removed: { col: number; row: number }[];
  /** Grid AFTER cascade (after this step's removal + drop + refill). */
  gridAfter: Grid;
  /** Multipliers present on the grid AFTER this step (cumulative, FS only). */
  multipliersAfter: MultiplierTile[];
  /** Sum of all pay multiples from this step's wins (× base bet). */
  stepPay: number;
}

export type SpinMode = 'base' | 'ante' | 'buy' | 'freespins';

export interface SpinInput {
  bet: number;       // base bet (USD float, e.g. 1.00)
  mode: SpinMode;    // 'base' (1×), 'ante' (1.25×), 'buy' (100× — triggers FS), 'freespins' (internal)
  /** Random source: caller-provided seed for provably-fair, or system random. */
  rng: () => number; // returns [0,1)
}

export interface FreeSpinsState {
  /** Total free spins remaining (including any retriggers). */
  remaining: number;
  /** Spins played so far in this FS round. */
  played: number;
  /** Total win accumulated across the whole FS round (× base bet). */
  totalPayMultiple: number;
  /** Active multipliers on the grid for the CURRENT spin (cleared between spins). */
  // (no field — multipliers reset each spin per Pragmatic spec)
}

export interface SpinResult {
  /** Initial 6×5 grid before any tumbles. */
  initialGrid: Grid;
  /** Each tumble step in order. Empty array if first eval had no wins. */
  tumbles: TumbleStep[];
  /** Scatter symbols counted in initial grid (only base/ante mode). */
  scatterCount: number;
  /** Whether free spins were triggered by this spin (base/ante only). */
  freeSpinsTriggered: boolean;
  /** Number of free spins awarded (10 on trigger, +5 on retrigger). */
  freeSpinsAwarded: number;
  /** Multiplier tiles dropped during this spin (FS only, cumulative across tumbles). */
  multipliersOnGrid: MultiplierTile[];
  /** Sum of multipliers on grid (FS only). Applied to total win at end. */
  multiplierSum: number;
  /** Total pay multiple BEFORE multipliers (× base bet). */
  baseWinMultiple: number;
  /** Final pay multiple (baseWinMultiple × max(1, multiplierSum)) × base bet. */
  totalWinMultiple: number;
  /** Absolute total win in same currency unit as bet. */
  totalWin: number;
  /** Spin mode echoed back for client. */
  mode: SpinMode;
  /** Bet echoed back. */
  bet: number;
}

/** Result of a base/ante spin that triggers free spins, plus full FS rollout. */
export interface FullSpinResult extends SpinResult {
  /** If FS triggered, the full free spins sequence. */
  freeSpins?: FreeSpinsResult;
}

export interface FreeSpinsResult {
  /** Initial award (10). */
  awarded: number;
  /** Each individual free spin in order. */
  spins: SpinResult[];
  /** Retrigger events (when 3+ scatters hit during FS). */
  retriggers: { atSpinIndex: number; addedSpins: number }[];
  /** Total pay multiple of the entire FS round (sum of each spin's totalWinMultiple). */
  totalPayMultiple: number;
  /** Total absolute win of FS round. */
  totalWin: number;
}
