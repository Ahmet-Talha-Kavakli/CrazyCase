import {
  computeHMAC,
  type CC,
  type GameEngine,
  type Outcome,
  type Player,
  type RoundContext,
  type ValidationResult,
} from './deps';
import { rouletteRoll } from './mapper';
import { PAYOUT_MULTIPLIER, type RouletteInput, type RouletteResult } from './types';

export interface RouletteEngineConfig {
  /** Minimum bet per colour in CC. Default 10 CC (= $0.10). */
  minBetCC?: CC;
  /** Maximum bet per colour in CC. Default 10,000,000 CC (= $100k). */
  maxBetCC?: CC;
}

const DEFAULT_MIN_BET = 10n;
const DEFAULT_MAX_BET = 10_000_000n;

/**
 * RouletteEngine.
 *
 * Continuous multiplayer game — each player may stack multiple bets on
 * different colours within a single round, but no colour may be bet twice
 * by the same player (the orchestration layer merges client-side duplicates
 * before validation).
 *
 * The engine is pure: same `RoundContext` → same `Outcome`. Side effects
 * (balance moves, history writes) live above this layer.
 */
export class RouletteEngine implements GameEngine<RouletteInput, RouletteResult> {
  readonly gameType = 'roulette';

  private readonly minBetCC: CC;
  private readonly maxBetCC: CC;

  constructor(config: RouletteEngineConfig = {}) {
    this.minBetCC = config.minBetCC ?? DEFAULT_MIN_BET;
    this.maxBetCC = config.maxBetCC ?? DEFAULT_MAX_BET;
  }

  validateBet(_player: Player, wager: CC, input: RouletteInput): ValidationResult {
    if (!Array.isArray(input.bets) || input.bets.length === 0) {
      return { valid: false, reason: 'En az bir bahis gerekli.' };
    }

    const seen = new Set<string>();
    let total: CC = 0n;
    for (const bet of input.bets) {
      if (bet.color !== 'red' && bet.color !== 'black' && bet.color !== 'green') {
        return { valid: false, reason: `Geçersiz renk: ${String(bet.color)}` };
      }
      if (seen.has(bet.color)) {
        return { valid: false, reason: `Aynı renge ikinci kez bahis: ${bet.color}` };
      }
      seen.add(bet.color);
      if (typeof bet.amountCC !== 'bigint') {
        return { valid: false, reason: `${bet.color} bahsi bigint olmalı.` };
      }
      if (bet.amountCC < this.minBetCC) {
        return { valid: false, reason: `${bet.color} bahsi minimum altında (${this.minBetCC} CC).` };
      }
      if (bet.amountCC > this.maxBetCC) {
        return { valid: false, reason: `${bet.color} bahsi maksimum üstünde (${this.maxBetCC} CC).` };
      }
      total += bet.amountCC;
    }

    if (wager !== total) {
      return { valid: false, reason: 'Wager bahislerin toplamına eşit olmalı.' };
    }

    return { valid: true };
  }

  async computeOutcome(ctx: RoundContext<RouletteInput>): Promise<Outcome<RouletteResult>> {
    const rngRaw = await computeHMAC(ctx.seeds.serverSeed, ctx.seeds.clientSeed, ctx.seeds.nonce);
    const { slot, color } = rouletteRoll(rngRaw);

    const players = Object.keys(ctx.bets);
    const playerId = players[0];
    if (playerId === undefined) {
      throw new Error('RouletteEngine: no bettor in round context');
    }

    let totalPayout: CC = 0n;
    for (const bet of ctx.input.bets) {
      if (bet.color === color) {
        const mult = PAYOUT_MULTIPLIER[bet.color];
        totalPayout += bet.amountCC * BigInt(mult);
      }
    }

    return {
      roundId: ctx.roundId,
      result: { winningSlot: slot, winningColor: color, totalPayout },
      payouts: { [playerId]: totalPayout },
      rngRaw,
      endedAt: Date.now(),
    };
  }
}
