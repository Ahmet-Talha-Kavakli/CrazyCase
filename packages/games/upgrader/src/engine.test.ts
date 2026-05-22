import { describe, expect, it } from 'vitest';
import { createServerSeed, hashServerSeed } from '@crazycase/provably-fair';
import type { Player, RoundContext } from '@crazycase/core';
import { UpgraderEngine } from './engine';
import type { UpgraderInput } from './types';

const ALICE: Player = { id: 'user_alice', username: 'alice' };

async function buildCtx(
  input: UpgraderInput,
  wager: bigint,
  nonce: number,
  clientSeed = 'test-client',
): Promise<RoundContext<UpgraderInput>> {
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  return {
    roundId: `round-${nonce}`,
    gameType: 'upgrader',
    players: [ALICE],
    bets: { [ALICE.id]: wager },
    seeds: { serverSeed, serverSeedHash, clientSeed, nonce },
    input,
    startedAt: Date.now(),
  };
}

describe('UpgraderEngine.validateBet', () => {
  const engine = new UpgraderEngine();

  it('accepts a valid upgrade (target > source, wager = source price)', () => {
    const input: UpgraderInput = {
      sourceSkinId: 's1',
      sourcePriceCC: 100n,
      targetSkinId: 't1',
      targetPriceCC: 250n,
    };
    expect(engine.validateBet(ALICE, 100n, input).valid).toBe(true);
  });

  it('rejects when target ≤ source', () => {
    const input: UpgraderInput = {
      sourceSkinId: 's1',
      sourcePriceCC: 250n,
      targetSkinId: 't1',
      targetPriceCC: 250n,
    };
    const result = engine.validateBet(ALICE, 250n, input);
    expect(result.valid).toBe(false);
  });

  it('rejects when wager does not equal source price', () => {
    const input: UpgraderInput = {
      sourceSkinId: 's1',
      sourcePriceCC: 100n,
      targetSkinId: 't1',
      targetPriceCC: 250n,
    };
    const result = engine.validateBet(ALICE, 99n, input);
    expect(result.valid).toBe(false);
  });

  it('rejects when target price is non-positive', () => {
    const input: UpgraderInput = {
      sourceSkinId: 's1',
      sourcePriceCC: 100n,
      targetSkinId: 't1',
      targetPriceCC: 0n,
    };
    expect(engine.validateBet(ALICE, 100n, input).valid).toBe(false);
  });

  it('rejects when source skin id is empty', () => {
    const input: UpgraderInput = {
      sourceSkinId: '',
      sourcePriceCC: 100n,
      targetSkinId: 't1',
      targetPriceCC: 250n,
    };
    expect(engine.validateBet(ALICE, 100n, input).valid).toBe(false);
  });

  it('rejects when target skin id is empty', () => {
    const input: UpgraderInput = {
      sourceSkinId: 's1',
      sourcePriceCC: 100n,
      targetSkinId: '',
      targetPriceCC: 250n,
    };
    expect(engine.validateBet(ALICE, 100n, input).valid).toBe(false);
  });
});

describe('UpgraderEngine.computeOutcome', () => {
  const engine = new UpgraderEngine();

  it('returns a result with probability ≈ source/target × edge', async () => {
    const ctx = await buildCtx(
      { sourceSkinId: 's1', sourcePriceCC: 100n, targetSkinId: 't1', targetPriceCC: 250n },
      100n,
      1,
    );
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.probability).toBeCloseTo((100 / 250) * 0.85, 6);
    expect(outcome.result.multiplier).toBe(2.5);
    expect(outcome.result.targetSkinId).toBe('t1');
  });

  it('rollValue ∈ [0, 1)', async () => {
    const ctx = await buildCtx(
      { sourceSkinId: 's1', sourcePriceCC: 100n, targetSkinId: 't1', targetPriceCC: 500n },
      100n,
      2,
    );
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.rollValue).toBeGreaterThanOrEqual(0);
    expect(outcome.result.rollValue).toBeLessThan(1);
  });

  it('won is true iff rollValue < probability', async () => {
    const ctx = await buildCtx(
      { sourceSkinId: 's1', sourcePriceCC: 100n, targetSkinId: 't1', targetPriceCC: 250n },
      100n,
      3,
    );
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.won).toBe(outcome.result.rollValue < outcome.result.probability);
  });

  it('credits target price as payout on win, 0 on loss', async () => {
    const ctx = await buildCtx(
      { sourceSkinId: 's1', sourcePriceCC: 100n, targetSkinId: 't1', targetPriceCC: 250n },
      100n,
      4,
    );
    const outcome = await engine.computeOutcome(ctx);
    if (outcome.result.won) {
      expect(outcome.payouts[ALICE.id]).toBe(250n);
    } else {
      expect(outcome.payouts[ALICE.id]).toBe(0n);
    }
  });

  it('is deterministic for identical contexts', async () => {
    const ctx = await buildCtx(
      { sourceSkinId: 's1', sourcePriceCC: 100n, targetSkinId: 't1', targetPriceCC: 250n },
      100n,
      5,
    );
    const a = await engine.computeOutcome(ctx);
    const b = await engine.computeOutcome(ctx);
    expect(a.result.won).toBe(b.result.won);
    expect(a.result.rollValue).toBe(b.result.rollValue);
    expect(a.rngRaw).toBe(b.rngRaw);
  });

  it('embeds rngRaw as a 64-char hex string', async () => {
    const ctx = await buildCtx(
      { sourceSkinId: 's1', sourcePriceCC: 100n, targetSkinId: 't1', targetPriceCC: 250n },
      100n,
      6,
    );
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.rngRaw).toMatch(/^[0-9a-f]{64}$/);
  });

  it('preserves roundId in the outcome', async () => {
    const ctx = await buildCtx(
      { sourceSkinId: 's1', sourcePriceCC: 100n, targetSkinId: 't1', targetPriceCC: 250n },
      100n,
      7,
    );
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.roundId).toBe(ctx.roundId);
  });

  it('long-run RTP across many rounds ≈ houseEdge (0.85)', async () => {
    const serverSeed = await createServerSeed();
    const serverSeedHash = await hashServerSeed(serverSeed);
    const source = 100n;
    const target = 250n;
    const N = 1500;
    let payoutTotal = 0n;
    for (let nonce = 0; nonce < N; nonce++) {
      const ctx: RoundContext<UpgraderInput> = {
        roundId: `r-${nonce}`,
        gameType: 'upgrader',
        players: [ALICE],
        bets: { [ALICE.id]: source },
        seeds: { serverSeed, serverSeedHash, clientSeed: 'rtp', nonce },
        input: {
          sourceSkinId: 's1',
          sourcePriceCC: source,
          targetSkinId: 't1',
          targetPriceCC: target,
        },
        startedAt: Date.now(),
      };
      const outcome = await engine.computeOutcome(ctx);
      payoutTotal += outcome.payouts[ALICE.id] ?? 0n;
    }
    const totalRisk = source * BigInt(N);
    const rtp = Number(payoutTotal) / Number(totalRisk);
    expect(rtp).toBeGreaterThan(0.75);
    expect(rtp).toBeLessThan(0.95);
  });

  it('exposes houseEdge constant via the engine instance', () => {
    const engineCustom = new UpgraderEngine({ houseEdge: 0.9 });
    expect(engineCustom.houseEdge).toBe(0.9);
    expect(engine.houseEdge).toBe(0.85);
  });

  it('throws when there are no bettors', async () => {
    const serverSeed = await createServerSeed();
    const serverSeedHash = await hashServerSeed(serverSeed);
    const ctx: RoundContext<UpgraderInput> = {
      roundId: 'no-bettor',
      gameType: 'upgrader',
      players: [],
      bets: {},
      seeds: { serverSeed, serverSeedHash, clientSeed: 'x', nonce: 1 },
      input: {
        sourceSkinId: 's1',
        sourcePriceCC: 100n,
        targetSkinId: 't1',
        targetPriceCC: 250n,
      },
      startedAt: Date.now(),
    };
    await expect(engine.computeOutcome(ctx)).rejects.toThrow(/no bettor/);
  });
});
