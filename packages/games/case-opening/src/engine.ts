import {
  computeHMAC,
  type CC,
  type GameEngine,
  type Outcome,
  type Player,
  type RoundContext,
  type ValidationResult,
} from './deps';
import { caseRoll } from './mapper';
import type { CaseConfig, CaseOpeningInput, CaseOpeningResult } from './types';

/**
 * Resolves case configs at runtime. Pluggable so that in production the
 * orchestrator can hand in a DB-backed source while tests can use an in-memory map.
 */
export interface CaseRegistry {
  get(caseId: string): CaseConfig | undefined;
}

export class InMemoryCaseRegistry implements CaseRegistry {
  private readonly map: Map<string, CaseConfig>;

  constructor(cases: readonly CaseConfig[]) {
    this.map = new Map(cases.map((c) => [c.id, c]));
  }

  get(caseId: string): CaseConfig | undefined {
    return this.map.get(caseId);
  }
}

export class CaseOpeningEngine implements GameEngine<CaseOpeningInput, CaseOpeningResult> {
  readonly gameType = 'case-opening';

  constructor(private readonly registry: CaseRegistry) {}

  validateBet(_player: Player, wager: CC, input: CaseOpeningInput): ValidationResult {
    const caseConfig = this.registry.get(input.caseId);
    if (!caseConfig) {
      return { valid: false, reason: `Unknown case: ${input.caseId}` };
    }
    if (wager !== caseConfig.priceCC) {
      return {
        valid: false,
        reason: `Wager ${wager} does not match case price ${caseConfig.priceCC}`,
      };
    }
    return { valid: true };
  }

  async computeOutcome(
    ctx: RoundContext<CaseOpeningInput>,
  ): Promise<Outcome<CaseOpeningResult>> {
    const caseConfig = this.registry.get(ctx.input.caseId);
    if (!caseConfig) {
      throw new Error(`CaseOpeningEngine: unknown case ${ctx.input.caseId}`);
    }

    const rngRaw = await computeHMAC(
      ctx.seeds.serverSeed,
      ctx.seeds.clientSeed,
      ctx.seeds.nonce,
    );

    const winning = caseRoll(rngRaw, caseConfig.pool);

    // Single-player game: payout is the won skin's CC value to the bettor.
    // The skin transfer itself is the orchestrator's job (inventory write).
    const players = Object.keys(ctx.bets);
    const winnerId = players[0];
    if (winnerId === undefined) {
      throw new Error('CaseOpeningEngine: no bettor in round context');
    }

    return {
      roundId: ctx.roundId,
      result: {
        caseId: caseConfig.id,
        wonSkin: winning.skin,
        rarity: winning.skin.rarity,
      },
      payouts: { [winnerId]: winning.skin.priceCC },
      rngRaw,
      endedAt: Date.now(),
    };
  }
}
