import {
  computeHMAC,
  type CC,
  type GameEngine,
  type Outcome,
  type Player,
  type RoundContext,
  type SkinRarity,
  type ValidationResult,
} from './deps';
import { contractsRoll } from './mapper';
import { CONTRACT_INPUT_COUNT, nextRarity } from './rarity-chain';
import type { ContractsInput, ContractsResult, SkinPoolItem } from './types';

/**
 * Resolves the output pool for a given target rarity at runtime.
 *
 * Pluggable so the orchestrator can hand in a DB-backed implementation in
 * production while tests can use an in-memory mock. The default
 * SeedPoolRegistry consumes the canonical SEED_CASES from the case-opening
 * package and unions all skins of each rarity tier.
 */
export interface ContractsPoolRegistry {
  /**
   * Pool of candidate output skins at the given rarity. The order returned is
   * part of the PF verification contract — callers must walk the pool in the
   * same order during reproduction.
   */
  getPool(rarity: SkinRarity): readonly SkinPoolItem[];
}

export class InMemoryPoolRegistry implements ContractsPoolRegistry {
  private readonly map: Map<SkinRarity, readonly SkinPoolItem[]>;

  constructor(pools: Partial<Record<SkinRarity, readonly SkinPoolItem[]>>) {
    this.map = new Map();
    for (const [rarity, pool] of Object.entries(pools) as [
      SkinRarity,
      readonly SkinPoolItem[] | undefined,
    ][]) {
      if (pool !== undefined && pool.length > 0) {
        this.map.set(rarity, pool);
      }
    }
  }

  getPool(rarity: SkinRarity): readonly SkinPoolItem[] {
    return this.map.get(rarity) ?? [];
  }
}

export class ContractsEngine
  implements GameEngine<ContractsInput, ContractsResult>
{
  readonly gameType = 'contracts';

  constructor(private readonly registry: ContractsPoolRegistry) {}

  /**
   * Validate the player's submitted input before we touch the wallet.
   *
   * Note: the wager itself is the *value of the 10 source skins*, deducted
   * by the orchestrator at inventory level — there is no CC bet for
   * contracts. We still implement validateBet so the engine adheres to the
   * GameEngine contract; the wager field is informational only.
   */
  validateBet(
    _player: Player,
    _wager: CC,
    input: ContractsInput,
  ): ValidationResult {
    if (!Array.isArray(input.sourceSkinIds)) {
      return { valid: false, reason: 'sourceSkinIds must be an array' };
    }
    if (input.sourceSkinIds.length !== CONTRACT_INPUT_COUNT) {
      return {
        valid: false,
        reason: `A contract requires exactly ${CONTRACT_INPUT_COUNT} source skins (got ${input.sourceSkinIds.length})`,
      };
    }
    // No duplicate inventory instance ids — each must be a unique skin.
    if (new Set(input.sourceSkinIds).size !== input.sourceSkinIds.length) {
      return { valid: false, reason: 'sourceSkinIds contains duplicates' };
    }
    const expectedTarget = nextRarity(input.sourceRarity);
    if (expectedTarget === null) {
      return {
        valid: false,
        reason: `Cannot run a contract on rarity "${input.sourceRarity}" — it is at the top of the chain`,
      };
    }
    if (input.targetRarity !== expectedTarget) {
      return {
        valid: false,
        reason: `targetRarity must be "${expectedTarget}" for sourceRarity "${input.sourceRarity}" (got "${input.targetRarity}")`,
      };
    }
    const pool = this.registry.getPool(input.targetRarity);
    if (pool.length === 0) {
      return {
        valid: false,
        reason: `No skins available at target rarity "${input.targetRarity}"`,
      };
    }
    return { valid: true };
  }

  async computeOutcome(
    ctx: RoundContext<ContractsInput>,
  ): Promise<Outcome<ContractsResult>> {
    const expectedTarget = nextRarity(ctx.input.sourceRarity);
    if (expectedTarget === null) {
      throw new Error(
        `ContractsEngine: rarity "${ctx.input.sourceRarity}" cannot be contracted further`,
      );
    }
    if (ctx.input.targetRarity !== expectedTarget) {
      throw new Error(
        `ContractsEngine: targetRarity "${ctx.input.targetRarity}" does not match expected "${expectedTarget}"`,
      );
    }
    if (ctx.input.sourceSkinIds.length !== CONTRACT_INPUT_COUNT) {
      throw new Error(
        `ContractsEngine: expected ${CONTRACT_INPUT_COUNT} source skins, got ${ctx.input.sourceSkinIds.length}`,
      );
    }

    const pool = this.registry.getPool(ctx.input.targetRarity);
    if (pool.length === 0) {
      throw new Error(
        `ContractsEngine: empty pool for target rarity "${ctx.input.targetRarity}"`,
      );
    }

    const rngRaw = await computeHMAC(
      ctx.seeds.serverSeed,
      ctx.seeds.clientSeed,
      ctx.seeds.nonce,
    );
    const winning = contractsRoll(rngRaw, pool);

    const players = Object.keys(ctx.bets);
    const winnerId = players[0];
    if (winnerId === undefined) {
      throw new Error('ContractsEngine: no bettor in round context');
    }

    return {
      roundId: ctx.roundId,
      result: {
        wonSkinId: winning.skin.id,
        wonSkin: winning.skin,
        rngRaw,
        sourceRarity: ctx.input.sourceRarity,
        targetRarity: ctx.input.targetRarity,
      },
      // Single-player payout convention: the CC value of the produced skin
      // goes to the bettor. The actual inventory swap (debit 10 sources,
      // credit 1 target) is the orchestrator's job.
      payouts: { [winnerId]: winning.skin.priceCC },
      rngRaw,
      endedAt: Date.now(),
    };
  }
}
