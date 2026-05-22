import { describe, expect, it } from 'vitest';
import { createServerSeed, hashServerSeed } from '@crazycase/provably-fair';
import type { Player, RoundContext } from '@crazycase/core';
import { CrashEngine } from './engine';
import { crashMultiplier } from './mapper';
import { computeHMAC } from '@crazycase/provably-fair';
import type { CrashInput } from './types';

const ALICE: Player = { id: 'user_alice', username: 'alice' };
const engine = new CrashEngine();

async function buildContext(input: CrashInput, bet: bigint, nonce: number): Promise<RoundContext<CrashInput>> {
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  return {
    roundId: `round-${nonce}`,
    gameType: 'crash',
    players: [ALICE],
    bets: { [ALICE.id]: bet },
    seeds: { serverSeed, serverSeedHash, clientSeed: 'test', nonce },
    input,
    startedAt: Date.now(),
  };
}

describe('CrashEngine.validateBet', () => {
  it('accepts a valid bet with auto-cashout', () => {
    const result = engine.validateBet(ALICE, 100n, { betCC: 100n, autoCashout: 2.0 });
    expect(result.valid).toBe(true);
  });

  it('rejects bet below minimum', () => {
    const result = engine.validateBet(ALICE, 1n, { betCC: 1n });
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

describe('CrashEngine.computeOutcome', () => {
  it('pays out when auto-cashout target is below the crash point', async () => {
    // Find a (server, client, nonce) combo where crash > 2.0
    let ctx: RoundContext<CrashInput> | null = null;
    for (let nonce = 0; nonce < 200 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 1000n, autoCashout: 1.5 }, 1000n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (crashMultiplier(rng) >= 1.5) ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.busted).toBe(false);
    expect(outcome.result.cashoutMultiplier).toBe(1.5);
    expect(outcome.result.payoutCC).toBe(1500n);
  });

  it('busts when crash point is below auto-cashout target', async () => {
    let ctx: RoundContext<CrashInput> | null = null;
    for (let nonce = 0; nonce < 500 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 1000n, autoCashout: 50 }, 1000n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (crashMultiplier(rng) < 50) ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.busted).toBe(true);
    expect(outcome.result.payoutCC).toBe(0n);
  });

  it('manual cashout takes precedence over auto-cashout', async () => {
    let ctx: RoundContext<CrashInput> | null = null;
    for (let nonce = 0; nonce < 200 && ctx === null; nonce++) {
      const probe = await buildContext(
        { betCC: 1000n, autoCashout: 5.0, manualCashout: 1.5 },
        1000n,
        nonce,
      );
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (crashMultiplier(rng) >= 1.5) ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.cashoutMultiplier).toBe(1.5);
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
  });
});
