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
  multiplierForUpgrade,
  probabilityForUpgrade,
  UPGRADER_HOUSE_EDGE,
  UPGRADER_MAX_PROBABILITY,
  upgraderRoll,
} from './mapper';
import type { UpgraderInput, UpgraderResult } from './types';

export interface UpgraderEngineConfig {
  /** House edge multiplier on fair odds. Default 0.85 (15% edge). */
  houseEdge?: number;
  /** Max success probability cap. Default 0.95. */
  maxProbability?: number;
  /** Minimum source skin price in CC. Default 1 (anything positive). */
  minSourceCC?: CC;
}

const DEFAULT_MIN_SOURCE = 1n;

/**
 * Upgrader engine — single-player. Stateless: probability is a pure function
 * of (sourceCC, targetCC, houseEdge) and the outcome is a pure function of
 * (rngRaw, probability). The orchestrator handles the inventory swap.
 *
 * Wager semantics: `wager` equals the source skin price (= what the player is
 * risking). On success the orchestrator credits the target skin (worth more);
 * on failure nothing is credited. The source skin is *always* consumed.
 */
export class UpgraderEngine implements GameEngine<UpgraderInput, UpgraderResult> {
  readonly gameType = 'upgrader';

  readonly houseEdge: number;
  readonly maxProbability: number;
  private readonly minSourceCC: CC;

  constructor(config: UpgraderEngineConfig = {}) {
    this.houseEdge = config.houseEdge ?? UPGRADER_HOUSE_EDGE;
    this.maxProbability = config.maxProbability ?? UPGRADER_MAX_PROBABILITY;
    this.minSourceCC = config.minSourceCC ?? DEFAULT_MIN_SOURCE;
  }

  validateBet(_player: Player, wager: CC, input: UpgraderInput): ValidationResult {
    if (input.sourcePriceCC < this.minSourceCC) {
      return { valid: false, reason: `Source skin price below minimum (${this.minSourceCC})` };
    }
    if (input.targetPriceCC <= 0n) {
      return { valid: false, reason: 'Target skin price must be positive' };
    }
    if (input.targetPriceCC <= input.sourcePriceCC) {
      return {
        valid: false,
        reason: 'Target skin must be more valuable than the source',
      };
    }
    if (wager !== input.sourcePriceCC) {
      return { valid: false, reason: 'Wager must equal the source skin price' };
    }
    if (typeof input.sourceSkinId !== 'string' || input.sourceSkinId.length === 0) {
      return { valid: false, reason: 'sourceSkinId is required' };
    }
    if (typeof input.targetSkinId !== 'string' || input.targetSkinId.length === 0) {
      return { valid: false, reason: 'targetSkinId is required' };
    }
    return { valid: true };
  }

  async computeOutcome(ctx: RoundContext<UpgraderInput>): Promise<Outcome<UpgraderResult>> {
    const rngRaw = await computeHMAC(
      ctx.seeds.serverSeed,
      ctx.seeds.clientSeed,
      ctx.seeds.nonce,
    );

    const players = Object.keys(ctx.bets);
    const playerId = players[0];
    if (playerId === undefined) {
      throw new Error('UpgraderEngine: no bettor in round context');
    }

    const probability = probabilityForUpgrade(
      ctx.input.sourcePriceCC,
      ctx.input.targetPriceCC,
      this.houseEdge,
      this.maxProbability,
    );
    const multiplier = multiplierForUpgrade(ctx.input.sourcePriceCC, ctx.input.targetPriceCC);
    const rollValue = upgraderRoll(rngRaw);
    const won = rollValue < probability;

    // Payout is the target skin's CC value on win, 0 on loss. The orchestrator
    // performs the inventory swap separately — this number is a settled-bet ledger
    // entry for RTP / analytics.
    const payoutCC: CC = won ? ctx.input.targetPriceCC : 0n;

    return {
      roundId: ctx.roundId,
      result: {
        won,
        rollValue,
        probability,
        multiplier,
        targetSkinId: ctx.input.targetSkinId,
      },
      payouts: { [playerId]: payoutCC },
      rngRaw,
      endedAt: Date.now(),
    };
  }
}
