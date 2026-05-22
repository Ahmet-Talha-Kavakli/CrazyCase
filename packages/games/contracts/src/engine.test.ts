import { describe, expect, it } from 'vitest';
import { createServerSeed, hashServerSeed } from '@crazycase/provably-fair';
import type { Player, RoundContext, SkinRarity } from '@crazycase/core';
import { ContractsEngine, InMemoryPoolRegistry } from './engine';
import { nextRarity, RARITY_CHAIN } from './rarity-chain';
import { seedPoolsByRarity } from './seed-pools';
import type { ContractsInput, SkinPoolItem } from './types';

const ALICE: Player = { id: 'user_alice', username: 'alice' };

function makeSkin(id: string, priceCC: bigint, rarity: SkinRarity) {
  return {
    id,
    name: id,
    weapon: 'test',
    exterior: 'FT' as const,
    rarity,
    priceCC,
    imageUrl: '',
  };
}

function ids(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `inv-${i}`);
}

async function buildCtx(
  input: ContractsInput,
  nonce: number,
): Promise<RoundContext<ContractsInput>> {
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  return {
    roundId: `contracts-${nonce}`,
    gameType: 'contracts',
    players: [ALICE],
    bets: { [ALICE.id]: 0n },
    seeds: { serverSeed, serverSeedHash, clientSeed: 'test-client', nonce },
    input,
    startedAt: Date.now(),
  };
}

const seedPools = seedPoolsByRarity();
const registry = new InMemoryPoolRegistry(seedPools);
const engine = new ContractsEngine(registry);

describe('ContractsEngine.validateBet', () => {
  it('accepts a well-formed milspec → restricted contract', () => {
    const result = engine.validateBet(ALICE, 0n, {
      sourceSkinIds: ids(10),
      sourceRarity: 'milspec',
      targetRarity: 'restricted',
    });
    expect(result.valid).toBe(true);
  });

  it('rejects an input with fewer than 10 source skins', () => {
    const result = engine.validateBet(ALICE, 0n, {
      sourceSkinIds: ids(9),
      sourceRarity: 'milspec',
      targetRarity: 'restricted',
    });
    expect(result.valid).toBe(false);
  });

  it('rejects an input with more than 10 source skins', () => {
    const result = engine.validateBet(ALICE, 0n, {
      sourceSkinIds: ids(11),
      sourceRarity: 'milspec',
      targetRarity: 'restricted',
    });
    expect(result.valid).toBe(false);
  });

  it('rejects duplicate source skin ids', () => {
    const dupes = ids(10);
    dupes[1] = dupes[0]!;
    const result = engine.validateBet(ALICE, 0n, {
      sourceSkinIds: dupes,
      sourceRarity: 'milspec',
      targetRarity: 'restricted',
    });
    expect(result.valid).toBe(false);
  });

  it('rejects contraband as a source rarity (no tier above)', () => {
    const result = engine.validateBet(ALICE, 0n, {
      sourceSkinIds: ids(10),
      sourceRarity: 'contraband',
      targetRarity: 'contraband',
    });
    expect(result.valid).toBe(false);
  });

  it('rejects a mismatched targetRarity', () => {
    const result = engine.validateBet(ALICE, 0n, {
      sourceSkinIds: ids(10),
      sourceRarity: 'milspec',
      targetRarity: 'covert',
    });
    expect(result.valid).toBe(false);
  });

  it('rejects when the target pool is empty', () => {
    const empty = new ContractsEngine(new InMemoryPoolRegistry({}));
    const result = empty.validateBet(ALICE, 0n, {
      sourceSkinIds: ids(10),
      sourceRarity: 'milspec',
      targetRarity: 'restricted',
    });
    expect(result.valid).toBe(false);
  });
});

describe('ContractsEngine.computeOutcome', () => {
  it('returns a winning skin of the target rarity', async () => {
    const ctx = await buildCtx(
      {
        sourceSkinIds: ids(10),
        sourceRarity: 'milspec',
        targetRarity: 'restricted',
      },
      1,
    );
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.wonSkin.rarity).toBe('restricted');
    expect(outcome.result.targetRarity).toBe('restricted');
    expect(outcome.result.sourceRarity).toBe('milspec');
    expect(outcome.result.wonSkin.id).toBe(outcome.result.wonSkinId);
  });

  it('embeds the round id and a 64-hex-char rngRaw', async () => {
    const ctx = await buildCtx(
      {
        sourceSkinIds: ids(10),
        sourceRarity: 'milspec',
        targetRarity: 'restricted',
      },
      2,
    );
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.roundId).toBe(ctx.roundId);
    expect(outcome.rngRaw).toMatch(/^[0-9a-f]{64}$/);
    expect(outcome.result.rngRaw).toBe(outcome.rngRaw);
  });

  it('is deterministic — identical context yields identical outcome', async () => {
    const ctx = await buildCtx(
      {
        sourceSkinIds: ids(10),
        sourceRarity: 'restricted',
        targetRarity: 'classified',
      },
      9,
    );
    const o1 = await engine.computeOutcome(ctx);
    const o2 = await engine.computeOutcome(ctx);
    expect(o1.result.wonSkinId).toBe(o2.result.wonSkinId);
    expect(o1.rngRaw).toBe(o2.rngRaw);
  });

  it('throws when the source rarity has no tier above', async () => {
    const ctx = await buildCtx(
      {
        sourceSkinIds: ids(10),
        sourceRarity: 'contraband',
        targetRarity: 'contraband',
      },
      11,
    );
    await expect(engine.computeOutcome(ctx)).rejects.toThrow(/cannot be contracted/);
  });

  it('throws when the target rarity does not match nextRarity(source)', async () => {
    const ctx = await buildCtx(
      {
        sourceSkinIds: ids(10),
        sourceRarity: 'milspec',
        targetRarity: 'covert',
      },
      12,
    );
    await expect(engine.computeOutcome(ctx)).rejects.toThrow(/does not match/);
  });

  it('throws when the source count is wrong', async () => {
    const ctx = await buildCtx(
      {
        sourceSkinIds: ids(8),
        sourceRarity: 'milspec',
        targetRarity: 'restricted',
      },
      13,
    );
    await expect(engine.computeOutcome(ctx)).rejects.toThrow(/expected 10 source skins/);
  });

  it('throws when the target pool is empty', async () => {
    const empty = new ContractsEngine(new InMemoryPoolRegistry({}));
    const ctx = await buildCtx(
      {
        sourceSkinIds: ids(10),
        sourceRarity: 'milspec',
        targetRarity: 'restricted',
      },
      14,
    );
    await expect(empty.computeOutcome(ctx)).rejects.toThrow(/empty pool/);
  });

  it('credits the winning skin price as payout to the single bettor', async () => {
    const ctx = await buildCtx(
      {
        sourceSkinIds: ids(10),
        sourceRarity: 'milspec',
        targetRarity: 'restricted',
      },
      15,
    );
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.payouts[ALICE.id]).toBe(outcome.result.wonSkin.priceCC);
  });
});

describe('rarity-chain', () => {
  it('walks the canonical chain from consumer to contraband', () => {
    expect(RARITY_CHAIN[0]).toBe('consumer');
    expect(RARITY_CHAIN[RARITY_CHAIN.length - 1]).toBe('contraband');
  });

  it('nextRarity returns the tier immediately above', () => {
    expect(nextRarity('milspec')).toBe('restricted');
    expect(nextRarity('classified')).toBe('covert');
    expect(nextRarity('covert')).toBe('contraband');
  });

  it('nextRarity returns null for contraband (top of chain)', () => {
    expect(nextRarity('contraband')).toBe(null);
  });
});

describe('seedPoolsByRarity', () => {
  it('returns non-empty pools for the seed-catalogue tiers', () => {
    const pools = seedPoolsByRarity();
    expect(pools.milspec.length).toBeGreaterThan(0);
    expect(pools.restricted.length).toBeGreaterThan(0);
    expect(pools.classified.length).toBeGreaterThan(0);
    expect(pools.covert.length).toBeGreaterThan(0);
    expect(pools.contraband.length).toBeGreaterThan(0);
  });

  it('deduplicates skins that appear in multiple cases', () => {
    const pools = seedPoolsByRarity();
    for (const rarity of RARITY_CHAIN) {
      const ids = pools[rarity].map((p) => p.skin.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('only includes skins of the correct rarity in each bucket', () => {
    const pools = seedPoolsByRarity();
    for (const rarity of RARITY_CHAIN) {
      for (const entry of pools[rarity]) {
        expect(entry.skin.rarity).toBe(rarity);
        expect(entry.weight).toBeGreaterThan(0);
      }
    }
  });

  it('is stable across calls (memoised reference)', () => {
    expect(seedPoolsByRarity()).toBe(seedPoolsByRarity());
  });
});

describe('end-to-end contract via seed catalogue', () => {
  it('runs all valid source → target transitions and returns a target-tier skin', async () => {
    const pools = seedPoolsByRarity();
    for (const source of RARITY_CHAIN) {
      const target = nextRarity(source);
      if (target === null) continue;
      if (pools[target].length === 0) continue;
      const ctx = await buildCtx(
        {
          sourceSkinIds: ids(10),
          sourceRarity: source,
          targetRarity: target,
        },
        100 + RARITY_CHAIN.indexOf(source),
      );
      const outcome = await engine.computeOutcome(ctx);
      expect(outcome.result.wonSkin.rarity).toBe(target);
      const allowedIds = new Set(pools[target].map((p: SkinPoolItem) => p.skin.id));
      expect(allowedIds.has(outcome.result.wonSkinId)).toBe(true);
    }
  });
});
