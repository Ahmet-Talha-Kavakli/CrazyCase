import {
  computeHMAC,
  type CC,
  type GameEngine,
  type Outcome,
  type Player,
  type RoundContext,
  type ValidationResult,
} from './deps';
import { diceRoll } from './mapper';
import { diceMultiplier, floorMultiplier, isValidGuess, winChance } from './multiplier';
import { type DiceInput, type DiceResult } from './types';

export interface DiceEngineConfig {
  minBetCC?: CC;
  maxBetCC?: CC;
}

const DEFAULT_MIN_BET = 10n;
const DEFAULT_MAX_BET = 10_000_000n;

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
    if (!isValidGuess(input.guess)) {
      return { valid: false, reason: 'guess must be an integer in [1, 6]' };
    }
    return { valid: true };
  }

  async computeOutcome(ctx: RoundContext<DiceInput>): Promise<Outcome<DiceResult>> {
    const rngRaw = await computeHMAC(ctx.seeds.serverSeed, ctx.seeds.clientSeed, ctx.seeds.nonce);
    const { guess, betCC } = ctx.input;

    const roll = diceRoll(rngRaw);
    const chance = winChance();
    const multiplier = floorMultiplier(diceMultiplier());
    const won = roll === guess;
    const payoutCC: CC = won
      ? (betCC * BigInt(Math.round(multiplier * 10_000))) / 10_000n
      : 0n;

    const players = Object.keys(ctx.bets);
    const playerId = players[0];
    if (playerId === undefined) {
      throw new Error('DiceEngine: no bettor in round context');
    }

    return {
      roundId: ctx.roundId,
      result: { roll, guess, won, winChance: chance, multiplier, payoutCC },
      payouts: { [playerId]: payoutCC },
      rngRaw,
      endedAt: Date.now(),
    };
  }
}
