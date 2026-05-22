import {
  computeHMAC,
  type CC,
  type GameEngine,
  type Outcome,
  type Player,
  type RoundContext,
  type ValidationResult,
} from './deps';
import { coinflipParity, coinflipResult } from './mapper';
import type { CoinflipInput, CoinflipResult, CoinflipSide } from './types';

export interface CoinflipEngineConfig {
  /** Minimum bet in CC. Default 10 CC (= $0.10). */
  minBetCC?: CC;
  /** Maximum bet in CC. Default 10,000,000 CC (= $100k). Single-player free-play. */
  maxBetCC?: CC;
  /**
   * Multiplier (×100, integer) applied to the winner's bet to compute payout.
   *
   * Total pot when both seats are filled = 2 × bet. With no house edge the
   * winner would receive 200 (= 2.00×) of their bet. The default of 190 keeps
   * 10 of every 200 CC in the pot (= 5% of pot = 0.10× per player) as the
   * house take. This matches the industry standard 5% rake.
   */
  payoutMultiplierBp?: number;
}

const DEFAULT_MIN_BET = 10n;
const DEFAULT_MAX_BET = 10_000_000n;
const DEFAULT_PAYOUT_MULTIPLIER_BP = 190; // 1.90× of the winner's bet = 0.95 × 2× pot.

const VALID_SIDES: ReadonlySet<CoinflipSide> = new Set<CoinflipSide>(['T', 'CT']);

export class CoinflipEngine implements GameEngine<CoinflipInput, CoinflipResult> {
  readonly gameType = 'coinflip';

  private readonly minBetCC: CC;
  private readonly maxBetCC: CC;
  private readonly payoutMultiplierBp: number;

  constructor(config: CoinflipEngineConfig = {}) {
    this.minBetCC = config.minBetCC ?? DEFAULT_MIN_BET;
    this.maxBetCC = config.maxBetCC ?? DEFAULT_MAX_BET;
    this.payoutMultiplierBp = config.payoutMultiplierBp ?? DEFAULT_PAYOUT_MULTIPLIER_BP;
  }

  validateBet(_player: Player, wager: CC, input: CoinflipInput): ValidationResult {
    if (wager !== input.betCC) {
      return { valid: false, reason: 'Wager must equal CoinflipInput.betCC' };
    }
    if (wager < this.minBetCC) {
      return { valid: false, reason: `Bet below minimum (${this.minBetCC})` };
    }
    if (wager > this.maxBetCC) {
      return { valid: false, reason: `Bet above maximum (${this.maxBetCC})` };
    }
    if (!VALID_SIDES.has(input.creatorSide)) {
      return { valid: false, reason: 'creatorSide must be "T" or "CT"' };
    }
    return { valid: true };
  }

  async computeOutcome(ctx: RoundContext<CoinflipInput>): Promise<Outcome<CoinflipResult>> {
    if (ctx.players.length !== 2) {
      throw new Error('CoinflipEngine: expected exactly 2 players in the round context');
    }
    const [a, b] = ctx.players;
    if (a === undefined || b === undefined) {
      throw new Error('CoinflipEngine: round context missing players');
    }
    const aBet = ctx.bets[a.id];
    const bBet = ctx.bets[b.id];
    if (aBet === undefined || bBet === undefined) {
      throw new Error('CoinflipEngine: round context missing bets for both players');
    }
    if (aBet !== bBet) {
      throw new Error('CoinflipEngine: both players must wager the same amount');
    }
    if (aBet < this.minBetCC) {
      throw new Error('CoinflipEngine: bet below minimum');
    }

    const { creatorId, creatorSide } = ctx.input;
    if (creatorId !== a.id && creatorId !== b.id) {
      throw new Error('CoinflipEngine: creatorId does not match either seated player');
    }
    if (!VALID_SIDES.has(creatorSide)) {
      throw new Error('CoinflipEngine: creatorSide must be "T" or "CT"');
    }

    const opponentId = creatorId === a.id ? b.id : a.id;
    const opponentSide: CoinflipSide = creatorSide === 'T' ? 'CT' : 'T';

    const rngRaw = await computeHMAC(ctx.seeds.serverSeed, ctx.seeds.clientSeed, ctx.seeds.nonce);
    const winnerSide = coinflipResult(rngRaw);
    const rngParity = coinflipParity(rngRaw);
    const winnerId = winnerSide === creatorSide ? creatorId : opponentId;

    // Payout: winner's bet × payoutMultiplierBp / 100. Loser gets 0. Difference
    // between (winner's bet × 200 / 100) and the actual payout is the house cut.
    const payoutCC = (aBet * BigInt(this.payoutMultiplierBp)) / 100n;

    const payouts: Record<string, CC> = {
      [creatorId]: 0n,
      [opponentId]: 0n,
    };
    payouts[winnerId] = payoutCC;

    // Reference the unused side variable to keep TS happy without disabling rules.
    void opponentSide;

    return {
      roundId: ctx.roundId,
      result: { winnerSide, winnerId, payoutCC, rngParity },
      payouts,
      rngRaw,
      endedAt: Date.now(),
    };
  }
}
