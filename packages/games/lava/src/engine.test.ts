import { describe, expect, it } from 'vitest';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import type { Player, RoundContext } from '@crazycase/core';
import { LavaEngine } from './engine';
import { lavaCrashPoint } from './mapper';
import type { LavaInput } from './types';

const ALICE: Player = { id: 'user_alice', username: 'alice' };
const engine = new LavaEngine();

async function buildContext(input: LavaInput, bet: bigint, nonce: number): Promise<RoundContext<LavaInput>> {
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  return {
    roundId: `round-${nonce}`,
    gameType: 'lava',
    players: [ALICE],
    bets: { [ALICE.id]: bet },
    seeds: { serverSeed, serverSeedHash, clientSeed: 'test', nonce },
    input,
    startedAt: Date.now(),
  };
}

describe('LavaEngine.validateBet', () => {
  it('accepts a valid bet with auto-cashout', () => {
    const result = engine.validateBet(ALICE, 100n, { betCC: 100n, autoCashout: 2.0 });
    expect(result.valid).toBe(true);
  });

  it('rejects wager mismatching betCC', () => {
    const result = engine.validateBet(ALICE, 50n, { betCC: 100n });
    expect(result.valid).toBe(false);
  });

  it('rejects bet below minimum', () => {
    const result = engine.validateBet(ALICE, 1n, { betCC: 1n });
    expect(result.valid).toBe(false);
  });

  it('rejects bet above maximum', () => {
    const huge = 1_000_000_000n;
    const result = engine.validateBet(ALICE, huge, { betCC: huge });
    expect(result.valid).toBe(false);
  });

  it('rejects auto-cashout below 1.01', () => {
    const result = engine.validateBet(ALICE, 100n, { betCC: 100n, autoCashout: 1.0 });
    expect(result.valid).toBe(false);
  });

  it('rejects auto-cashout above max (1000×)', () => {
    const result = engine.validateBet(ALICE, 100n, { betCC: 100n, autoCashout: 1001 });
    expect(result.valid).toBe(false);
  });
});

describe('LavaEngine.computeOutcome', () => {
  it('pays out when auto-cashout target is below the crash point', async () => {
    let ctx: RoundContext<LavaInput> | null = null;
    for (let nonce = 0; nonce < 500 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 1000n, autoCashout: 1.5 }, 1000n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (lavaCrashPoint(rng) >= 1.5) ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.busted).toBe(false);
    expect(outcome.result.cashoutMultiplier).toBe(1.5);
    expect(outcome.result.payoutCC).toBe(1500n);
  });

  it('busts when crash point is below auto-cashout target', async () => {
    let ctx: RoundContext<LavaInput> | null = null;
    for (let nonce = 0; nonce < 500 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 1000n, autoCashout: 50 }, 1000n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (lavaCrashPoint(rng) < 50) ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.busted).toBe(true);
    expect(outcome.result.payoutCC).toBe(0n);
    expect(outcome.result.cashoutMultiplier).toBeNull();
  });

  it('manual cashout takes precedence over auto-cashout', async () => {
    let ctx: RoundContext<LavaInput> | null = null;
    for (let nonce = 0; nonce < 500 && ctx === null; nonce++) {
      const probe = await buildContext(
        { betCC: 1000n, autoCashout: 5.0, manualCashout: 1.5 },
        1000n,
        nonce,
      );
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (lavaCrashPoint(rng) >= 1.5) ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.cashoutMultiplier).toBe(1.5);
  });

  it('busts when no cashout target provided', async () => {
    const ctx = await buildContext({ betCC: 1000n }, 1000n, 7);
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.busted).toBe(true);
    expect(outcome.result.cashoutMultiplier).toBeNull();
    expect(outcome.result.payoutCC).toBe(0n);
  });

  it('embeds rngRaw and roundId for audit', async () => {
    const ctx = await buildContext({ betCC: 100n, autoCashout: 2.0 }, 100n, 1);
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.rngRaw).toMatch(/^[0-9a-f]{64}$/);
    expect(outcome.roundId).toBe(ctx.roundId);
  });

  it('is deterministic for the same context', async () => {
    const ctx = await buildContext({ betCC: 500n, autoCashout: 3.0 }, 500n, 99);
    const a = await engine.computeOutcome(ctx);
    const b = await engine.computeOutcome(ctx);
    expect(a.result.crashPoint).toBe(b.result.crashPoint);
    expect(a.rngRaw).toBe(b.rngRaw);
    expect(a.result.payoutCC).toBe(b.result.payoutCC);
  });

  it('records payouts on the outcome map keyed by player id', async () => {
    let ctx: RoundContext<LavaInput> | null = null;
    for (let nonce = 0; nonce < 500 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 200n, autoCashout: 1.2 }, 200n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (lavaCrashPoint(rng) >= 1.2) ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.payouts[ALICE.id]).toBe(outcome.result.payoutCC);
  });
});
