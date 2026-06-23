/**
 * Lava engine — single-turn validation + outcome computation.
 *
 * The room (server-side singleton) drives the ladder: it calls the engine once
 * per turn with the player's pick and gets back the layout + survived flag.
 * The engine itself is stateless; ladder state lives in the room.
 */

import {
  computeHMAC,
  type CC,
  type GameEngine,
  type Outcome,
  type Player,
  type RoundContext,
  type ValidationResult,
} from './deps';
import { lavaLayoutFromHex } from './mapper';
import { BOARD_SIZE, type LavaInput, type LavaTurnResult } from './types';

export interface LavaEngineConfig {
  minBetCC?: CC;
  maxBetCC?: CC;
}

const DEFAULT_MIN_BET = 10n;
const DEFAULT_MAX_BET = 10_000_000n;

export class LavaEngine implements GameEngine<LavaInput, LavaTurnResult> {
  readonly gameType = 'lava';

  private readonly minBetCC: CC;
  private readonly maxBetCC: CC;

  constructor(config: LavaEngineConfig = {}) {
    this.minBetCC = config.minBetCC ?? DEFAULT_MIN_BET;
    this.maxBetCC = config.maxBetCC ?? DEFAULT_MAX_BET;
  }

  validateBet(_player: Player, wager: CC, input: LavaInput): ValidationResult {
    if (wager !== input.betCC) {
      return { valid: false, reason: 'Wager must equal LavaInput.betCC' };
    }
    if (wager < this.minBetCC) {
      return { valid: false, reason: `Bet below minimum (${this.minBetCC})` };
    }
    if (wager > this.maxBetCC) {
      return { valid: false, reason: `Bet above maximum (${this.maxBetCC})` };
    }
    if (!Number.isInteger(input.cellIndex) || input.cellIndex < 0 || input.cellIndex >= BOARD_SIZE) {
      return { valid: false, reason: `cellIndex must be integer in [0..${BOARD_SIZE - 1}]` };
    }
    return { valid: true };
  }

  async computeOutcome(ctx: RoundContext<LavaInput>): Promise<Outcome<LavaTurnResult>> {
    const rngRaw = await computeHMAC(ctx.seeds.serverSeed, ctx.seeds.clientSeed, ctx.seeds.nonce);
    const layout = lavaLayoutFromHex(rngRaw);
    const players = Object.keys(ctx.bets);
    const playerId = players[0];
    if (playerId === undefined) {
      throw new Error('LavaEngine: no bettor in round context');
    }
    const survived = !layout.lavaCells.includes(ctx.input.cellIndex);
    const bet = ctx.bets[playerId]!;
    return {
      roundId: ctx.roundId,
      result: {
        layout,
        survived,
        multiplier: 1,
      },
      payouts: { [playerId]: survived ? bet : 0n },
      rngRaw,
      endedAt: Date.now(),
    };
  }
}
