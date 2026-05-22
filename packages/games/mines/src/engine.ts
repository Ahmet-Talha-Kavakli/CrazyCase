import {
  computeHMAC,
  type CC,
  type GameEngine,
  type Outcome,
  type Player,
  type RoundContext,
  type ValidationResult,
} from './deps';
import { minesLayout } from './mapper';
import {
  floorMultiplier,
  MINES_GRID_SIZE,
  MINES_MAX_MINES,
  MINES_MIN_MINES,
  minesMultiplier,
} from './multiplier';
import type { MinesInput, MinesResult } from './types';

export interface MinesEngineConfig {
  /** Minimum bet in CC. Default 10 CC (= $0.10). */
  minBetCC?: CC;
  /** Maximum bet in CC. Default 10,000,000 CC (= $100k). Single-player free-play. */
  maxBetCC?: CC;
}

const DEFAULT_MIN_BET = 10n;
const DEFAULT_MAX_BET = 10_000_000n;

/**
 * Mines engine — single-player. Layout is precomputed (provably) at round
 * start; the engine itself is *stateless* and computes the canonical outcome
 * from a finalised RoundContext containing the player's reveal sequence and
 * cashout flag.
 *
 * Lifecycle (orchestrated by the server-side session manager):
 *   1. Round start: `precomputeLayout(serverSeed, clientSeed, nonce, mineCount)`
 *      gives the server the mine indices. They are kept secret until settle.
 *   2. Per reveal: session manager checks `tileIndex ∈ mines` to decide if the
 *      click is safe or a bust; pushes onto `revealOrder`.
 *   3. Settle: session manager calls `computeOutcome` with the full reveal list
 *      and `cashedOut` flag set appropriately.
 *
 * The same `precomputeLayout` is exported as `minesLayout` from `./mapper` so the
 * verifier can independently reconstruct the layout from the revealed seed.
 */
export class MinesEngine implements GameEngine<MinesInput, MinesResult> {
  readonly gameType = 'mines';

  private readonly minBetCC: CC;
  private readonly maxBetCC: CC;

  constructor(config: MinesEngineConfig = {}) {
    this.minBetCC = config.minBetCC ?? DEFAULT_MIN_BET;
    this.maxBetCC = config.maxBetCC ?? DEFAULT_MAX_BET;
  }

  validateBet(_player: Player, wager: CC, input: MinesInput): ValidationResult {
    if (wager !== input.betCC) {
      return { valid: false, reason: 'Wager must equal MinesInput.betCC' };
    }
    if (wager < this.minBetCC) {
      return { valid: false, reason: `Bet below minimum (${this.minBetCC})` };
    }
    if (wager > this.maxBetCC) {
      return { valid: false, reason: `Bet above maximum (${this.maxBetCC})` };
    }
    if (!Number.isInteger(input.mineCount) || input.mineCount < MINES_MIN_MINES || input.mineCount > MINES_MAX_MINES) {
      return {
        valid: false,
        reason: `mineCount must be an integer in [${MINES_MIN_MINES}, ${MINES_MAX_MINES}]`,
      };
    }
    if (input.revealOrder !== undefined) {
      if (!Array.isArray(input.revealOrder)) {
        return { valid: false, reason: 'revealOrder must be an array' };
      }
      const seen = new Set<number>();
      for (const idx of input.revealOrder) {
        if (!Number.isInteger(idx) || idx < 0 || idx >= MINES_GRID_SIZE) {
          return { valid: false, reason: 'revealOrder contains an out-of-range tile index' };
        }
        if (seen.has(idx)) {
          return { valid: false, reason: 'revealOrder contains duplicate tile indices' };
        }
        seen.add(idx);
      }
    }
    return { valid: true };
  }

  /**
   * Pure helper — given seed material, return the mine layout. Same function used
   * by the verifier; exposed here for convenience and to keep all PF logic colocated.
   */
  static async precomputeLayout(
    serverSeed: string,
    clientSeed: string,
    nonce: number,
    mineCount: number,
  ): Promise<{ mines: number[]; rngRaw: string }> {
    const rngRaw = await computeHMAC(serverSeed, clientSeed, nonce);
    return { mines: minesLayout(rngRaw, mineCount), rngRaw };
  }

  async computeOutcome(ctx: RoundContext<MinesInput>): Promise<Outcome<MinesResult>> {
    const rngRaw = await computeHMAC(ctx.seeds.serverSeed, ctx.seeds.clientSeed, ctx.seeds.nonce);
    const { mineCount, revealOrder = [], cashedOut = false } = ctx.input;
    const mines = minesLayout(rngRaw, mineCount);
    const mineSet = new Set(mines);

    const players = Object.keys(ctx.bets);
    const playerId = players[0];
    if (playerId === undefined) {
      throw new Error('MinesEngine: no bettor in round context');
    }
    const bet = ctx.bets[playerId]!;

    // Walk the reveal order. Stop on the first mine (bust) or run to the end.
    let safeCount = 0;
    let busted = false;
    const revealed: number[] = [];
    for (const tile of revealOrder) {
      revealed.push(tile);
      if (mineSet.has(tile)) {
        busted = true;
        break;
      }
      safeCount += 1;
    }

    let finalMultiplier = 1.0;
    let payoutCC: CC = 0n;
    if (!busted && cashedOut && safeCount > 0) {
      finalMultiplier = floorMultiplier(minesMultiplier(safeCount, mineCount));
      // Payout floored at 2dp resolution via the multiplier; CC is integer.
      payoutCC = (bet * BigInt(Math.round(finalMultiplier * 100))) / 100n;
    }

    return {
      roundId: ctx.roundId,
      result: { mines, revealed, busted, finalMultiplier, payoutCC },
      payouts: { [playerId]: payoutCC },
      rngRaw,
      endedAt: Date.now(),
    };
  }
}
