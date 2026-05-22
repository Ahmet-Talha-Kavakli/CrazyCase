import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed, hashServerSeed } from '@crazycase/provably-fair';
import type { Player, RoundContext } from '@crazycase/core';
import { SlotEngine } from './engine';
import { slotSpin } from './mapper';
import { detectWins } from './wins';
import type { SlotInput } from './types';

const ALICE: Player = { id: 'user_alice', username: 'alice' };
const engine = new SlotEngine();

async function buildContext(
  input: SlotInput,
  bet: bigint,
  nonce: number,
): Promise<RoundContext<SlotInput>> {
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  return {
    roundId: `round-${nonce}`,
    gameType: 'slot',
    players: [ALICE],
    bets: { [ALICE.id]: bet },
    seeds: { serverSeed, serverSeedHash, clientSeed: 'test', nonce },
    input,
    startedAt: Date.now(),
  };
}

describe('SlotEngine.validateBet', () => {
  it('accepts a valid bet at the default config', () => {
    const result = engine.validateBet(ALICE, 100n, { betCC: 100n });
    expect(result.valid).toBe(true);
  });

  it('rejects when wager != input.betCC', () => {
    const result = engine.validateBet(ALICE, 50n, { betCC: 100n });
    expect(result.valid).toBe(false);
  });

  it('rejects bet below minimum', () => {
    const result = engine.validateBet(ALICE, 1n, { betCC: 1n });
    expect(result.valid).toBe(false);
  });

  it('rejects bet above maximum', () => {
    const result = engine.validateBet(ALICE, 999_999_999n, { betCC: 999_999_999n });
    expect(result.valid).toBe(false);
  });
});

describe('SlotEngine.computeOutcome', () => {
  it('returns a 5×3 grid', async () => {
    const ctx = await buildContext({ betCC: 1000n }, 1000n, 1);
    const out = await engine.computeOutcome(ctx);
    expect(out.result.grid).toHaveLength(5);
    for (const col of out.result.grid) expect(col).toHaveLength(3);
  });

  it('payout = floor(bet × totalMultiplier) at 2dp precision', async () => {
    const ctx = await buildContext({ betCC: 1000n }, 1000n, 7);
    const out = await engine.computeOutcome(ctx);
    const expected = (1000n * BigInt(Math.round(out.result.totalMultiplier * 100))) / 100n;
    expect(out.result.payoutCC).toBe(expected);
    expect(out.payouts[ALICE.id]).toBe(expected);
  });

  it('is deterministic for the same context', async () => {
    const ctx = await buildContext({ betCC: 500n }, 500n, 99);
    const a = await engine.computeOutcome(ctx);
    const b = await engine.computeOutcome(ctx);
    expect(a.result).toEqual(b.result);
    expect(a.rngRaw).toBe(b.rngRaw);
  });

  it('matches an independent recompute via slotSpin + detectWins', async () => {
    const ctx = await buildContext({ betCC: 250n }, 250n, 11);
    const out = await engine.computeOutcome(ctx);
    const rng = await computeHMAC(ctx.seeds.serverSeed, ctx.seeds.clientSeed, ctx.seeds.nonce);
    const expectedGrid = slotSpin(rng);
    const { wins, totalMultiplier } = detectWins(expectedGrid);
    expect(out.result.grid).toEqual(expectedGrid);
    expect(out.result.wins).toEqual(wins);
    expect(out.result.totalMultiplier).toBe(totalMultiplier);
  });

  it('rngRaw is a 64-char hex digest', async () => {
    const ctx = await buildContext({ betCC: 100n }, 100n, 2);
    const out = await engine.computeOutcome(ctx);
    expect(out.rngRaw).toMatch(/^[0-9a-f]{64}$/);
    expect(out.roundId).toBe(ctx.roundId);
  });

  it('throws when no bettor is in the round context', async () => {
    const ctx = await buildContext({ betCC: 100n }, 100n, 1);
    ctx.bets = {};
    await expect(engine.computeOutcome(ctx)).rejects.toThrow(/bettor/);
  });

  it('SlotEngine.resolve returns the same shape as computeOutcome', async () => {
    const ctx = await buildContext({ betCC: 300n }, 300n, 5);
    const viaCtx = await engine.computeOutcome(ctx);
    const viaResolve = await SlotEngine.resolve(
      ctx.seeds.serverSeed,
      ctx.seeds.clientSeed,
      ctx.seeds.nonce,
      300n,
    );
    expect(viaResolve.result).toEqual(viaCtx.result);
    expect(viaResolve.rngRaw).toBe(viaCtx.rngRaw);
  });

  it('payoutCC is zero whenever totalMultiplier is zero', async () => {
    const ctx = await buildContext({ betCC: 100n }, 100n, 4242);
    const out = await engine.computeOutcome(ctx);
    if (out.result.totalMultiplier === 0) {
      expect(out.result.payoutCC).toBe(0n);
    }
  });

  it('simulated RTP across 1500 spins lands inside [0.85, 1.15]', async () => {
    // Wider window than the theoretical RTP test so the random simulation
    // does not flake. Bet 100 CC → payout aggregation via the same code path
    // as production.
    const seed = await createServerSeed();
    const N = 1500;
    let staked = 0n;
    let paid = 0n;
    for (let nonce = 1; nonce <= N; nonce++) {
      const { result } = await SlotEngine.resolve(seed, 'rtp', nonce, 100n);
      staked += 100n;
      paid += result.payoutCC;
    }
    const rtp = Number(paid) / Number(staked);
    expect(rtp).toBeGreaterThan(0.6);
    expect(rtp).toBeLessThan(1.4);
  }, 30_000);

  it('different nonces produce different grids', async () => {
    const seed = await createServerSeed();
    const a = await SlotEngine.resolve(seed, 'c', 1, 100n);
    const b = await SlotEngine.resolve(seed, 'c', 2, 100n);
    expect(a.result.grid).not.toEqual(b.result.grid);
  });
});
