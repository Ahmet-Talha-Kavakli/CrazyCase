import {
  computeHMAC,
  type CC,
  type GameEngine,
  type Outcome,
  type Player,
  type RoundContext,
  type ValidationResult,
} from './deps';
import { crashMultiplier } from './mapper';
import type { CrashInput, CrashResult } from './types';

export interface CrashEngineConfig {
  /** Minimum bet in CC. Default 10 CC (= $0.10). */
  minBetCC?: CC;
  /** Maximum bet in CC. Default 10,000,000 CC (= $100k). Single-player free-play. */
  maxBetCC?: CC;
  /** Maximum auto-cashout target. Defends against silly inputs; default 1000×. */
  maxAutoCashout?: number;
}

const DEFAULT_MIN_BET = 10n;
const DEFAULT_MAX_BET = 10_000_000n;
const DEFAULT_MAX_AUTO_CASHOUT = 1000;

export class CrashEngine implements GameEngine<CrashInput, CrashResult> {
  readonly gameType = 'crash';

  private readonly minBetCC: CC;
  private readonly maxBetCC: CC;
  private readonly maxAutoCashout: number;

  constructor(config: CrashEngineConfig = {}) {
    this.minBetCC = config.minBetCC ?? DEFAULT_MIN_BET;
    this.maxBetCC = config.maxBetCC ?? DEFAULT_MAX_BET;
    this.maxAutoCashout = config.maxAutoCashout ?? DEFAULT_MAX_AUTO_CASHOUT;
  }

  validateBet(_player: Player, wager: CC, input: CrashInput): ValidationResult {
    if (wager !== input.betCC) {
      return { valid: false, reason: 'Wager must equal CrashInput.betCC' };
    }
    if (wager < this.minBetCC) {
      return { valid: false, reason: `Bet below minimum (${this.minBetCC})` };
    }
    if (wager > this.maxBetCC) {
      return { valid: false, reason: `Bet above maximum (${this.maxBetCC})` };
    }
    if (input.autoCashout !== undefined) {
      if (!Number.isFinite(input.autoCashout) || input.autoCashout < 1.01) {
        return { valid: false, reason: 'Auto cashout must be >= 1.01' };
      }
      if (input.autoCashout > this.maxAutoCashout) {
        return { valid: false, reason: `Auto cashout must be <= ${this.maxAutoCashout}` };
      }
    }
    return { valid: true };
  }

  async computeOutcome(ctx: RoundContext<CrashInput>): Promise<Outcome<CrashResult>> {
    const rngRaw = await computeHMAC(ctx.seeds.serverSeed, ctx.seeds.clientSeed, ctx.seeds.nonce);
    const crashPoint = crashMultiplier(rngRaw);

    const players = Object.keys(ctx.bets);
    const playerId = players[0];
    if (playerId === undefined) {
      throw new Error('CrashEngine: no bettor in round context');
    }
    const bet = ctx.bets[playerId]!;
    const { manualCashout, autoCashout } = ctx.input;

    let intendedCashout: number | undefined = undefined;
    if (manualCashout !== undefined && manualCashout >= 1.01) {
      intendedCashout = manualCashout;
    } else if (autoCashout !== undefined && autoCashout >= 1.01) {
      intendedCashout = autoCashout;
    }

    let cashoutMultiplier: number | null = null;
    let payoutCC: CC = 0n;
    let busted = true;

    if (intendedCashout !== undefined && intendedCashout <= crashPoint) {
      cashoutMultiplier = Math.floor(intendedCashout * 100) / 100;
      busted = false;
      // payout = bet × multiplier, integer CC truncating fractional cents.
      payoutCC = (bet * BigInt(Math.round(cashoutMultiplier * 100))) / 100n;
    }

    return {
      roundId: ctx.roundId,
      result: { crashPoint, cashoutMultiplier, busted, payoutCC },
      payouts: { [playerId]: payoutCC },
      rngRaw,
      endedAt: Date.now(),
    };
  }
}
