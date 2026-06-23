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
import { floorMultiplier, minesMultiplier } from './multiplier';
import {
  MINES_GRID_SIZES,
  MINES_MIN_MINES,
  maxMinesFor,
  tileCount,
  type MinesGridSize,
  type MinesInput,
  type MinesResult,
} from './types';

export interface MinesEngineConfig {
  minBetCC?: CC;
  maxBetCC?: CC;
}

const DEFAULT_MIN_BET = 10n;
const DEFAULT_MAX_BET = 10_000_000n;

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
    if (!(MINES_GRID_SIZES as readonly number[]).includes(input.gridSize)) {
      return { valid: false, reason: `gridSize must be one of ${MINES_GRID_SIZES.join(', ')}` };
    }
    const maxMines = maxMinesFor(input.gridSize);
    if (
      !Number.isInteger(input.mineCount) ||
      input.mineCount < MINES_MIN_MINES ||
      input.mineCount > maxMines
    ) {
      return {
        valid: false,
        reason: `mineCount must be an integer in [${MINES_MIN_MINES}, ${maxMines}] for ${input.gridSize}×${input.gridSize}`,
      };
    }
    if (input.revealOrder) {
      const seen = new Set<number>();
      const T = tileCount(input.gridSize);
      for (const tile of input.revealOrder) {
        if (!Number.isInteger(tile) || tile < 0 || tile >= T) {
          return { valid: false, reason: 'revealOrder contains an out-of-range tile' };
        }
        if (seen.has(tile)) {
          return { valid: false, reason: 'revealOrder contains a duplicate tile' };
        }
        seen.add(tile);
      }
    }
    return { valid: true };
  }

  async computeOutcome(ctx: RoundContext<MinesInput>): Promise<Outcome<MinesResult>> {
    const rngRaw = await computeHMAC(ctx.seeds.serverSeed, ctx.seeds.clientSeed, ctx.seeds.nonce);
    const { mineCount, gridSize, revealOrder = [], cashedOut = false, betCC } = ctx.input;
    const mines = minesLayout(rngRaw, mineCount, gridSize);
    const mineSet = new Set(mines);

    const players = Object.keys(ctx.bets);
    const playerId = players[0];
    if (playerId === undefined) {
      throw new Error('MinesEngine: no bettor in round context');
    }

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

    let finalMultiplier = 0;
    let payoutCC: CC = 0n;
    if (busted) {
      finalMultiplier = 0;
      payoutCC = 0n;
    } else if (cashedOut && safeCount > 0) {
      finalMultiplier = floorMultiplier(minesMultiplier(safeCount, mineCount, gridSize));
      payoutCC = (betCC * BigInt(Math.round(finalMultiplier * 100))) / 100n;
    } else {
      finalMultiplier = 1.0;
      payoutCC = betCC;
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
