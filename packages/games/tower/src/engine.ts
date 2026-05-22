import {
  computeHMAC,
  type CC,
  type GameEngine,
  type Outcome,
  type Player,
  type RoundContext,
  type ValidationResult,
} from './deps';
import { getTowerConfig, isTowerDifficulty } from './config';
import { towerLayout } from './mapper';
import { floorMultiplier, towerMultiplier } from './multiplier';
import type { TowerInput, TowerResult } from './types';

export interface TowerEngineConfig {
  /** Minimum bet in CC. Default 10 CC (= $0.10). */
  minBetCC?: CC;
  /** Maximum bet in CC. Default 10,000,000 CC (= $100k). Single-player free-play. */
  maxBetCC?: CC;
}

const DEFAULT_MIN_BET = 10n;
const DEFAULT_MAX_BET = 10_000_000n;

/**
 * Tower engine — single-player. Layout (per-row mine columns) is precomputed
 * (provably) at round start; the engine itself is *stateless* and computes the
 * canonical outcome from a finalised RoundContext containing the player's
 * column picks per row and the cashout flag.
 *
 * Lifecycle (orchestrated by the server-side session manager):
 *   1. Round start: `precomputeLayout(serverSeed, clientSeed, nonce, difficulty)`
 *      gives the server the per-row mine column indices. Kept secret until
 *      settle.
 *   2. Per reveal: session checks `column ∈ layout[row]` to decide bust or
 *      advance; pushes onto `revealOrder` and increments the row.
 *   3. Settle: session calls `computeOutcome` with the full reveal list and
 *      `cashedOut` flag set appropriately.
 */
export class TowerEngine implements GameEngine<TowerInput, TowerResult> {
  readonly gameType = 'tower';

  private readonly minBetCC: CC;
  private readonly maxBetCC: CC;

  constructor(config: TowerEngineConfig = {}) {
    this.minBetCC = config.minBetCC ?? DEFAULT_MIN_BET;
    this.maxBetCC = config.maxBetCC ?? DEFAULT_MAX_BET;
  }

  validateBet(_player: Player, wager: CC, input: TowerInput): ValidationResult {
    if (wager !== input.betCC) {
      return { valid: false, reason: 'Wager must equal TowerInput.betCC' };
    }
    if (wager < this.minBetCC) {
      return { valid: false, reason: `Bet below minimum (${this.minBetCC})` };
    }
    if (wager > this.maxBetCC) {
      return { valid: false, reason: `Bet above maximum (${this.maxBetCC})` };
    }
    if (!isTowerDifficulty(input.difficulty)) {
      return {
        valid: false,
        reason: `difficulty must be one of "easy"|"medium"|"hard"|"master"`,
      };
    }
    const { rows, cols } = getTowerConfig(input.difficulty);
    if (input.revealOrder !== undefined) {
      if (!Array.isArray(input.revealOrder)) {
        return { valid: false, reason: 'revealOrder must be an array' };
      }
      if (input.revealOrder.length > rows) {
        return { valid: false, reason: `revealOrder exceeds tower height (${rows})` };
      }
      for (const col of input.revealOrder) {
        if (!Number.isInteger(col) || col < 0 || col >= cols) {
          return {
            valid: false,
            reason: `revealOrder contains an out-of-range column (must be in [0, ${cols}))`,
          };
        }
      }
    }
    return { valid: true };
  }

  /**
   * Pure helper — given seed material + difficulty, return the per-row mine
   * layout. Same function used by the verifier; exposed here for convenience
   * and to keep all PF logic colocated.
   */
  static async precomputeLayout(
    serverSeed: string,
    clientSeed: string,
    nonce: number,
    difficulty: TowerInput['difficulty'],
  ): Promise<{ layout: number[][]; rngRaw: string }> {
    const rngRaw = await computeHMAC(serverSeed, clientSeed, nonce);
    return { layout: towerLayout(rngRaw, difficulty), rngRaw };
  }

  async computeOutcome(ctx: RoundContext<TowerInput>): Promise<Outcome<TowerResult>> {
    const rngRaw = await computeHMAC(ctx.seeds.serverSeed, ctx.seeds.clientSeed, ctx.seeds.nonce);
    const { difficulty, revealOrder = [], cashedOut = false } = ctx.input;
    const layout = towerLayout(rngRaw, difficulty);

    const players = Object.keys(ctx.bets);
    const playerId = players[0];
    if (playerId === undefined) {
      throw new Error('TowerEngine: no bettor in round context');
    }
    const bet = ctx.bets[playerId]!;

    // Walk the reveal order row by row. Stop on the first mine (bust) or run
    // to the end of the picks (player either still climbing or topped out).
    let level = 0;
    let busted = false;
    const revealed: number[] = [];
    for (let r = 0; r < revealOrder.length; r++) {
      const pick = revealOrder[r] as number;
      revealed.push(pick);
      const rowMines = layout[r] as number[];
      if (rowMines.includes(pick)) {
        busted = true;
        break;
      }
      level += 1;
    }

    let finalMultiplier = 1.0;
    let payoutCC: CC = 0n;
    if (!busted && level > 0) {
      const reachedTop = level === layout.length;
      // Auto-settle a top-out as a cashout even if the caller forgot the flag.
      if (cashedOut || reachedTop) {
        finalMultiplier = floorMultiplier(towerMultiplier(level, difficulty));
        payoutCC = (bet * BigInt(Math.round(finalMultiplier * 100))) / 100n;
      }
    }

    return {
      roundId: ctx.roundId,
      result: { layout, revealed, busted, finalMultiplier, payoutCC },
      payouts: { [playerId]: payoutCC },
      rngRaw,
      endedAt: Date.now(),
    };
  }
}
