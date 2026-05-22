import {
  computeHMAC,
  type CC,
  type GameEngine,
  type Outcome,
  type Player,
  type RoundContext,
  type ValidationResult,
} from './deps';
import {
  DICE_MAX_TARGET,
  DICE_MIN_TARGET,
  diceIsWin,
  diceMultiplier,
  diceProbability,
  diceRoll,
  floorMultiplier,
  roundTarget,
} from './mapper';
import type { DiceDirection, DiceInput, DiceResult } from './types';

export interface DiceEngineConfig {
  /** Minimum bet in CC. Default 10 CC (= $0.10). */
  minBetCC?: CC;
  /** Maximum bet in CC. Default 10,000,000 CC (= $100k). Single-player free-play. */
  maxBetCC?: CC;
}

const DEFAULT_MIN_BET = 10n;
const DEFAULT_MAX_BET = 10_000_000n;

/**
 * Dice (Hi-Lo) engine — single-player, on-demand. The PF seed bundle in
 * RoundContext maps deterministically to a single uniform roll in [0, 100);
 * the engine compares it against the player's (target, direction) and emits
 * the canonical outcome.
 *
 * Stateless and pure: no in-flight reveals, no cashout, no persistent state.
 * The session manager (apps/web/src/lib/dice-session.ts) is responsible for
 * generating fresh PF material per round and bookkeeping.
 */
export class DiceEngine implements GameEngine<DiceInput, DiceResult> {
  readonly gameType = 'dice';

  private readonly minBetCC: CC;
  private readonly maxBetCC: CC;

  constructor(config: DiceEngineConfig = {}) {
    this.minBetCC = config.minBetCC ?? DEFAULT_MIN_BET;
    this.maxBetCC = config.maxBetCC ?? DEFAULT_MAX_BET;
  }

  validateBet(_player: Player, wager: CC, input: DiceInput): ValidationResult {
    if (wager !== input.betCC) {
      return { valid: false, reason: 'Wager must equal DiceInput.betCC' };
    }
    if (wager < this.minBetCC) {
      return { valid: false, reason: `Bet below minimum (${this.minBetCC})` };
    }
    if (wager > this.maxBetCC) {
      return { valid: false, reason: `Bet above maximum (${this.maxBetCC})` };
    }
    if (input.direction !== 'under' && input.direction !== 'over') {
      return { valid: false, reason: 'direction must be "under" or "over"' };
    }
    if (typeof input.target !== 'number' || !Number.isFinite(input.target)) {
      return { valid: false, reason: 'target must be a finite number' };
    }
    const target = roundTarget(input.target);
    if (target < DICE_MIN_TARGET || target > DICE_MAX_TARGET) {
      return {
        valid: false,
        reason: `target must be in [${DICE_MIN_TARGET}, ${DICE_MAX_TARGET}] (got ${target})`,
      };
    }
    return { valid: true };
  }

  /**
   * Pure helper — given seed material plus the player's pick, return the
   * deterministic outcome. Exposed for the verifier and for synchronous-style
   * use by the session manager.
   */
  static async precomputeRoll(
    serverSeed: string,
    clientSeed: string,
    nonce: number,
  ): Promise<{ roll: number; rngRaw: string }> {
    const rngRaw = await computeHMAC(serverSeed, clientSeed, nonce);
    return { roll: diceRoll(rngRaw), rngRaw };
  }

  async computeOutcome(ctx: RoundContext<DiceInput>): Promise<Outcome<DiceResult>> {
    const rngRaw = await computeHMAC(ctx.seeds.serverSeed, ctx.seeds.clientSeed, ctx.seeds.nonce);
    const target = roundTarget(ctx.input.target);
    const direction: DiceDirection = ctx.input.direction;

    const players = Object.keys(ctx.bets);
    const playerId = players[0];
    if (playerId === undefined) {
      throw new Error('DiceEngine: no bettor in round context');
    }
    const bet = ctx.bets[playerId]!;

    const roll = diceRoll(rngRaw);
    const won = diceIsWin(roll, target, direction);
    const rawMultiplier = diceMultiplier(target, direction);
    const multiplier = floorMultiplier(rawMultiplier);
    const probability = diceProbability(target, direction);

    const payoutCC: CC = won ? (bet * BigInt(Math.round(multiplier * 100))) / 100n : 0n;

    return {
      roundId: ctx.roundId,
      result: {
        roll,
        won,
        multiplier,
        probability,
        payoutCC,
      },
      payouts: { [playerId]: payoutCC },
      rngRaw,
      endedAt: Date.now(),
    };
  }
}
