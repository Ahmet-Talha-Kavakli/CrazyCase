import type { CC } from './deps';

/**
 * Plinko is single-player, on-demand. A ball drops from the top of a triangular
 * peg grid. At each of `rows` peg layers it bounces either Left or Right —
 * deterministically from the PF seed — and finally lands in one of `rows + 1`
 * buckets at the bottom. Each bucket holds a multiplier from the canonical
 * Stake/Roobet table indexed by (rows, risk).
 *
 * The engine is fully stateless: given the seeds + input it returns the full
 * outcome (bounce path, bucket index, multiplier, payout) so the client can
 * animate the descent and verify independently.
 */

export type PlinkoRisk = 'low' | 'medium' | 'high';

/**
 * Supported peg-row counts. 8 is "fast/casual", 12 is balanced, 16 is the
 * Stake default for the headline payout tables.
 */
export type PlinkoRows = 8 | 12 | 16;

/**
 * Per-peg bounce. 'L' = ball deflects left (bucket index stays), 'R' = right
 * (bucket index increments by one).
 */
export type PlinkoStep = 'L' | 'R';

export interface PlinkoInput {
  /** Wager in CC. */
  betCC: CC;
  /** Number of peg rows. */
  rows: PlinkoRows;
  /** Multiplier-table selector. */
  risk: PlinkoRisk;
}

export interface PlinkoResult {
  /** Ordered bounce sequence, length === rows. */
  path: PlinkoStep[];
  /** Final bucket index in [0, rows]. Equals the count of 'R' steps in `path`. */
  bucketIndex: number;
  /** Multiplier the bucket pays (from PLINKO_MULTIPLIERS[rows][risk][bucketIndex]). */
  multiplier: number;
  /** Final payout in CC: floor(betCC × multiplier). */
  payoutCC: CC;
  /** Echo of rows/risk so consumers don't have to thread input separately. */
  rows: PlinkoRows;
  risk: PlinkoRisk;
}
