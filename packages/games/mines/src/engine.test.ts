import { describe, expect, it } from 'vitest';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import type { Player, RoundContext } from '@crazycase/core';
import { MinesEngine } from './engine';
import { minesLayout } from './mapper';
import { minesMultiplier, floorMultiplier } from './multiplier';
import type { MinesInput } from './types';

const ALICE: Player = { id: 'user_alice', username: 'alice' };
const engine = new MinesEngine();

async function buildContext(input: MinesInput, bet: bigint, nonce: number): Promise<RoundContext<MinesInput>> {
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  return {
    roundId: `round-${nonce}`,
    gameType: 'mines',
    players: [ALICE],
    bets: { [ALICE.id]: bet },
    seeds: { serverSeed, serverSeedHash, clientSeed: 'test', nonce },
    input,
    startedAt: Date.now(),
  };
}

describe('MinesEngine.validateBet', () => {
  it('accepts a valid bet with default mine count', () => {
    const result = engine.validateBet(ALICE, 100n, { betCC: 100n, mineCount: 3 });
    expect(result.valid).toBe(true);
  });

  it('rejects bet below minimum', () => {
    const result = engine.validateBet(ALICE, 1n, { betCC: 1n, mineCount: 3 });
    expect(result.valid).toBe(false);
  });

  it('rejects bet above maximum', () => {
    const result = engine.validateBet(ALICE, 999_999_999n, {
      betCC: 999_999_999n,
      mineCount: 3,
    });
    expect(result.valid).toBe(false);
  });

  it('rejects mineCount out of range', () => {
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, mineCount: 0 }).valid).toBe(false);
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, mineCount: 25 }).valid).toBe(false);
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, mineCount: 3.5 }).valid).toBe(false);
  });

  it('rejects revealOrder with duplicate tiles', () => {
    const result = engine.validateBet(ALICE, 100n, {
      betCC: 100n,
      mineCount: 3,
      revealOrder: [0, 1, 1],
    });
    expect(result.valid).toBe(false);
  });

  it('rejects revealOrder with out-of-range tile index', () => {
    const result = engine.validateBet(ALICE, 100n, {
      betCC: 100n,
      mineCount: 3,
      revealOrder: [0, 25],
    });
    expect(result.valid).toBe(false);
  });
});

describe('MinesEngine.computeOutcome', () => {
  it('pays out correctly on safe-only reveal + cashout', async () => {
    // Pick a (seed, nonce) where mineCount=3 layout doesn't include tile 0.
    let ctx: RoundContext<MinesInput> | null = null;
    for (let nonce = 0; nonce < 100 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 1000n, mineCount: 3, revealOrder: [], cashedOut: false }, 1000n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      const layout = minesLayout(rng, 3);
      if (!layout.includes(0) && !layout.includes(1)) {
        // Use this context with a 2-safe reveal + cashout
        probe.input = { betCC: 1000n, mineCount: 3, revealOrder: [0, 1], cashedOut: true };
        ctx = probe;
      }
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.busted).toBe(false);
    const expectedMul = floorMultiplier(minesMultiplier(2, 3));
    expect(outcome.result.finalMultiplier).toBeCloseTo(expectedMul, 4);
    // Payout = 1000 × multiplier (truncated to int CC).
    const expectedPayout = (1000n * BigInt(Math.round(expectedMul * 100))) / 100n;
    expect(outcome.result.payoutCC).toBe(expectedPayout);
  });

  it('busts with zero payout when reveal hits a mine', async () => {
    // Find a layout where tile 0 IS a mine.
    let ctx: RoundContext<MinesInput> | null = null;
    for (let nonce = 0; nonce < 500 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 1000n, mineCount: 3 }, 1000n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      const layout = minesLayout(rng, 3);
      if (layout.includes(0)) {
        probe.input = { betCC: 1000n, mineCount: 3, revealOrder: [0], cashedOut: false };
        ctx = probe;
      }
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.busted).toBe(true);
    expect(outcome.result.payoutCC).toBe(0n);
    expect(outcome.result.finalMultiplier).toBe(1.0);
    expect(outcome.result.revealed).toEqual([0]);
  });

  it('pays 0 when player reveals safe tiles but never cashes out', async () => {
    // safe reveal but cashedOut=false -> no payout (treat as round still open).
    let ctx: RoundContext<MinesInput> | null = null;
    for (let nonce = 0; nonce < 100 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 500n, mineCount: 3 }, 500n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      const layout = minesLayout(rng, 3);
      const safeTile = [0, 1, 2, 3, 4].find((t) => !layout.includes(t));
      if (safeTile !== undefined) {
        probe.input = { betCC: 500n, mineCount: 3, revealOrder: [safeTile], cashedOut: false };
        ctx = probe;
      }
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.busted).toBe(false);
    expect(outcome.result.payoutCC).toBe(0n);
  });

  it('cashout with 0 safe reveals pays nothing (cannot cash out before any reveal)', async () => {
    const ctx = await buildContext(
      { betCC: 1000n, mineCount: 3, revealOrder: [], cashedOut: true },
      1000n,
      1,
    );
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.payoutCC).toBe(0n);
    expect(outcome.result.finalMultiplier).toBe(1.0);
  });

  it('precomputeLayout matches what computeOutcome resolves', async () => {
    const ctx = await buildContext({ betCC: 100n, mineCount: 5, revealOrder: [], cashedOut: false }, 100n, 7);
    const { mines } = await MinesEngine.precomputeLayout(
      ctx.seeds.serverSeed,
      ctx.seeds.clientSeed,
      ctx.seeds.nonce,
      5,
    );
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.mines).toEqual(mines);
  });

  it('is deterministic for the same context', async () => {
    const ctx = await buildContext(
      { betCC: 500n, mineCount: 5, revealOrder: [10, 11, 12], cashedOut: true },
      500n,
      99,
    );
    const a = await engine.computeOutcome(ctx);
    const b = await engine.computeOutcome(ctx);
    expect(a.result).toEqual(b.result);
    expect(a.rngRaw).toBe(b.rngRaw);
  });

  it('embeds rngRaw and roundId for audit', async () => {
    const ctx = await buildContext({ betCC: 100n, mineCount: 3, revealOrder: [], cashedOut: false }, 100n, 2);
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.rngRaw).toMatch(/^[0-9a-f]{64}$/);
    expect(outcome.roundId).toBe(ctx.roundId);
  });
});
