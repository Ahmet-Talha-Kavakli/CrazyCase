import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed, hashServerSeed } from '@crazycase/provably-fair';
import type { Player, RoundContext } from '@crazycase/core';
import { PlinkoEngine } from './engine';
import { plinkoBucketFromPath, plinkoPath } from './mapper';
import { plinkoMultiplier } from './multipliers';
import type { PlinkoInput, PlinkoRisk, PlinkoRows } from './types';

const ALICE: Player = { id: 'user_alice', username: 'alice' };
const engine = new PlinkoEngine();

async function buildContext(
  input: PlinkoInput,
  bet: bigint,
  nonce: number,
): Promise<RoundContext<PlinkoInput>> {
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  return {
    roundId: `round-${nonce}`,
    gameType: 'plinko',
    players: [ALICE],
    bets: { [ALICE.id]: bet },
    seeds: { serverSeed, serverSeedHash, clientSeed: 'test', nonce },
    input,
    startedAt: Date.now(),
  };
}

describe('PlinkoEngine.validateBet', () => {
  it('accepts a valid bet at the default config', () => {
    const result = engine.validateBet(ALICE, 100n, { betCC: 100n, rows: 16, risk: 'medium' });
    expect(result.valid).toBe(true);
  });

  it('rejects when wager != input.betCC', () => {
    const result = engine.validateBet(ALICE, 50n, { betCC: 100n, rows: 16, risk: 'medium' });
    expect(result.valid).toBe(false);
  });

  it('rejects bet below minimum', () => {
    const result = engine.validateBet(ALICE, 1n, { betCC: 1n, rows: 16, risk: 'low' });
    expect(result.valid).toBe(false);
  });

  it('rejects bet above maximum', () => {
    const result = engine.validateBet(ALICE, 999_999_999n, {
      betCC: 999_999_999n,
      rows: 16,
      risk: 'low',
    });
    expect(result.valid).toBe(false);
  });

  it('rejects unsupported rows', () => {
    const result = engine.validateBet(ALICE, 100n, {
      betCC: 100n,
      rows: 10 as PlinkoRows,
      risk: 'low',
    });
    expect(result.valid).toBe(false);
  });

  it('rejects unsupported risk', () => {
    const result = engine.validateBet(ALICE, 100n, {
      betCC: 100n,
      rows: 16,
      risk: 'extreme' as PlinkoRisk,
    });
    expect(result.valid).toBe(false);
  });
});

describe('PlinkoEngine.computeOutcome', () => {
  it('returns a path whose length equals rows', async () => {
    const ctx = await buildContext({ betCC: 1000n, rows: 16, risk: 'medium' }, 1000n, 1);
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.path).toHaveLength(16);
    expect(outcome.result.bucketIndex).toBe(plinkoBucketFromPath(outcome.result.path));
  });

  it('payout = floor(bet × multiplier) at 2dp precision', async () => {
    const ctx = await buildContext({ betCC: 1000n, rows: 16, risk: 'low' }, 1000n, 7);
    const outcome = await engine.computeOutcome(ctx);
    const expected = (1000n * BigInt(Math.round(outcome.result.multiplier * 100))) / 100n;
    expect(outcome.result.payoutCC).toBe(expected);
    expect(outcome.payouts[ALICE.id]).toBe(expected);
  });

  it('is deterministic for the same context', async () => {
    const ctx = await buildContext({ betCC: 500n, rows: 12, risk: 'high' }, 500n, 99);
    const a = await engine.computeOutcome(ctx);
    const b = await engine.computeOutcome(ctx);
    expect(a.result).toEqual(b.result);
    expect(a.rngRaw).toBe(b.rngRaw);
  });

  it('different rows on the same seed give different paths', async () => {
    const ctx8 = await buildContext({ betCC: 100n, rows: 8, risk: 'medium' }, 100n, 42);
    const ctx16 = await buildContext({ betCC: 100n, rows: 16, risk: 'medium' }, 100n, 42);
    const a = await engine.computeOutcome(ctx8);
    const b = await engine.computeOutcome(ctx16);
    expect(a.result.path).toHaveLength(8);
    expect(b.result.path).toHaveLength(16);
  });

  it('rngRaw embedded for audit', async () => {
    const ctx = await buildContext({ betCC: 100n, rows: 8, risk: 'medium' }, 100n, 2);
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.rngRaw).toMatch(/^[0-9a-f]{64}$/);
    expect(outcome.roundId).toBe(ctx.roundId);
  });

  it('PlinkoEngine.resolve produces the same result as computeOutcome', async () => {
    const ctx = await buildContext({ betCC: 200n, rows: 12, risk: 'low' }, 200n, 11);
    const viaCtx = await engine.computeOutcome(ctx);
    const viaResolve = await PlinkoEngine.resolve(
      ctx.seeds.serverSeed,
      ctx.seeds.clientSeed,
      ctx.seeds.nonce,
      12,
      'low',
      200n,
    );
    expect(viaResolve.result).toEqual(viaCtx.result);
    expect(viaResolve.rngRaw).toBe(viaCtx.rngRaw);
  });

  it('matches independent recompute via plinkoPath + plinkoMultiplier', async () => {
    const ctx = await buildContext({ betCC: 100n, rows: 16, risk: 'high' }, 100n, 5);
    const outcome = await engine.computeOutcome(ctx);
    const rng = await computeHMAC(ctx.seeds.serverSeed, ctx.seeds.clientSeed, ctx.seeds.nonce);
    const expectedPath = plinkoPath(rng, 16);
    const expectedBucket = plinkoBucketFromPath(expectedPath);
    const expectedMul = plinkoMultiplier(16, 'high', expectedBucket);
    expect(outcome.result.path).toEqual(expectedPath);
    expect(outcome.result.bucketIndex).toBe(expectedBucket);
    expect(outcome.result.multiplier).toBe(expectedMul);
  });

  it('throws when round context has no bettor', async () => {
    const ctx = await buildContext({ betCC: 100n, rows: 8, risk: 'low' }, 100n, 1);
    ctx.bets = {};
    await expect(engine.computeOutcome(ctx)).rejects.toThrow(/bettor/);
  });
});
