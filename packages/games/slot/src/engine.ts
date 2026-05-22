import {
  computeHMAC,
  type CC,
  type GameEngine,
  type Outcome,
  type Player,
  type RoundContext,
  type ValidationResult,
} from './deps';
import { slotSpin } from './mapper';
import { detectWins } from './wins';
import type { SlotInput, SlotResult } from './types';

export interface SlotEngineConfig {
  /** Minimum bet in CC. Default 10 CC (= $0.10). */
  minBetCC?: CC;
  /** Maximum bet in CC. Default 10,000,000 CC (= $100k). Free-play. */
  maxBetCC?: CC;
}

const DEFAULT_MIN_BET = 10n;
const DEFAULT_MAX_BET = 10_000_000n;

/**
 * Slot engine — single-player. Each spin resolves atomically in one HMAC pass:
 *
 *   1. compute HMAC(serverSeed, clientSeed, nonce) → rngHex
 *   2. walk bytes of rngHex → 5×3 grid via the SYMBOLS weighted-draw mapper
 *   3. detectWins(grid) → win groups + totalMultiplier
 *   4. payoutCC = floor(betCC × totalMultiplier)  (integer-cent math)
 *
 * The PF mapper (`slotSpin`) and detector (`detectWins`) are re-exported so
 * the verifier can reconstruct the grid + payout independently from the
 * revealed server seed.
 */
export class SlotEngine implements GameEngine<SlotInput, SlotResult> {
  readonly gameType = 'slot';

  private readonly minBetCC: CC;
  private readonly maxBetCC: CC;

  constructor(config: SlotEngineConfig = {}) {
    this.minBetCC = config.minBetCC ?? DEFAULT_MIN_BET;
    this.maxBetCC = config.maxBetCC ?? DEFAULT_MAX_BET;
  }

  validateBet(_player: Player, wager: CC, input: SlotInput): ValidationResult {
    if (wager !== input.betCC) {
      return { valid: false, reason: 'Wager must equal SlotInput.betCC' };
    }
    if (wager < this.minBetCC) {
      return { valid: false, reason: `Bet below minimum (${this.minBetCC})` };
    }
    if (wager > this.maxBetCC) {
      return { valid: false, reason: `Bet above maximum (${this.maxBetCC})` };
    }
    return { valid: true };
  }

  /**
   * Pure resolver — exposed so session managers can compute & stash the
   * outcome at startRound without going through a full RoundContext. Mirrors
   * PlinkoEngine.resolve.
   */
  static async resolve(
    serverSeed: string,
    clientSeed: string,
    nonce: number,
    betCC: CC,
  ): Promise<{ result: SlotResult; rngRaw: string }> {
    const rngRaw = await computeHMAC(serverSeed, clientSeed, nonce);
    const grid = slotSpin(rngRaw);
    const { wins, totalMultiplier } = detectWins(grid);
    // Two-decimal-place integer arithmetic to avoid float drift on large
    // multipliers (e.g. crown 12+ pays 10000×).
    const payoutCC =
      (betCC * BigInt(Math.round(totalMultiplier * 100))) / 100n;
    return {
      result: { grid, wins, totalMultiplier, payoutCC },
      rngRaw,
    };
  }

  async computeOutcome(ctx: RoundContext<SlotInput>): Promise<Outcome<SlotResult>> {
    const { betCC } = ctx.input;

    const players = Object.keys(ctx.bets);
    const playerId = players[0];
    if (playerId === undefined) {
      throw new Error('SlotEngine: no bettor in round context');
    }
    const bet = ctx.bets[playerId];
    if (bet === undefined) {
      throw new Error('SlotEngine: missing bet for bettor');
    }
    if (bet !== betCC) {
      throw new Error('SlotEngine: bet/wager mismatch');
    }

    const { result, rngRaw } = await SlotEngine.resolve(
      ctx.seeds.serverSeed,
      ctx.seeds.clientSeed,
      ctx.seeds.nonce,
      betCC,
    );

    return {
      roundId: ctx.roundId,
      result,
      payouts: { [playerId]: result.payoutCC },
      rngRaw,
      endedAt: Date.now(),
    };
  }
}
