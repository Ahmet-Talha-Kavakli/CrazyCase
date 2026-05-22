import { describe, expect, it } from 'vitest';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import type { Player, RoundContext } from '@crazycase/core';
import { CrashPlusEngine } from './engine';
import { crashPlusPoint } from './mapper';
import type { CrashPlusInput } from './types';

const ALICE: Player = { id: 'user_alice', username: 'alice' };
const engine = new CrashPlusEngine();

async function buildContext(
  input: CrashPlusInput,
  bet: bigint,
  nonce: number,
  clientSeed = 'test',
): Promise<RoundContext<CrashPlusInput>> {
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  return {
    roundId: `round-${nonce}`,
    gameType: 'crash-plus',
    players: [ALICE],
    bets: { [ALICE.id]: bet },
    seeds: { serverSeed, serverSeedHash, clientSeed, nonce },
    input,
    startedAt: Date.now(),
  };
}

describe('CrashPlusEngine.validateBet', () => {
  it('accepts a valid bet with auto-cashout', () => {
    const result = engine.validateBet(ALICE, 100n, { betCC: 100n, autoCashout: 2.0 });
    expect(result.valid).toBe(true);
  });

  it('rejects bet below minimum', () => {
    const result = engine.validateBet(ALICE, 1n, { betCC: 1n });
    expect(result.valid).toBe(false);
  });

  it('rejects bet above maximum', () => {
    const result = engine.validateBet(ALICE, 999_999_999n, { betCC: 999_999_999n });
    expect(result.valid).toBe(false);
  });

  it('rejects when wager and input.betCC disagree', () => {
    const result = engine.validateBet(ALICE, 100n, { betCC: 200n });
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

describe('CrashPlusEngine.computeOutcome', () => {
  it('pays out when auto-cashout target is below the crash point', async () => {
    let ctx: RoundContext<CrashPlusInput> | null = null;
    for (let nonce = 0; nonce < 400 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 1000n, autoCashout: 1.5 }, 1000n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (crashPlusPoint(rng).crashPoint >= 1.5) ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.busted).toBe(false);
    expect(outcome.result.cashoutMultiplier).toBe(1.5);
    expect(outcome.result.payoutCC).toBe(1500n);
  });

  it('busts when crash point is below auto-cashout target', async () => {
    let ctx: RoundContext<CrashPlusInput> | null = null;
    for (let nonce = 0; nonce < 500 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 1000n, autoCashout: 50 }, 1000n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (crashPlusPoint(rng).crashPoint < 50) ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.busted).toBe(true);
    expect(outcome.result.payoutCC).toBe(0n);
    expect(outcome.result.cashoutMultiplier).toBeNull();
  });

  it('manual cashout takes precedence over auto-cashout', async () => {
    let ctx: RoundContext<CrashPlusInput> | null = null;
    for (let nonce = 0; nonce < 400 && ctx === null; nonce++) {
      const probe = await buildContext(
        { betCC: 1000n, autoCashout: 5.0, manualCashout: 1.5 },
        1000n,
        nonce,
      );
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (crashPlusPoint(rng).crashPoint >= 1.5) ctx = probe;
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
    expect(a.result.rushed).toBe(b.result.rushed);
    expect(a.rngRaw).toBe(b.rngRaw);
  });

  it('propagates the rushed flag and busts the bettor on a Rush round', async () => {
    // Hunt for a rushed round and confirm the engine returns rushed=true with
    // an immediate bust even at a low auto-cashout target.
    let ctx: RoundContext<CrashPlusInput> | null = null;
    for (let nonce = 0; nonce < 4000 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 1000n, autoCashout: 1.5 }, 1000n, nonce, 'rush-hunt');
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (crashPlusPoint(rng).rushed) ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.rushed).toBe(true);
    expect(outcome.result.crashPoint).toBe(1.0);
    expect(outcome.result.busted).toBe(true);
    expect(outcome.result.payoutCC).toBe(0n);
  });

  it('payout truncates fractional cents correctly', async () => {
    let ctx: RoundContext<CrashPlusInput> | null = null;
    for (let nonce = 0; nonce < 400 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 333n, autoCashout: 1.5 }, 333n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (crashPlusPoint(rng).crashPoint >= 1.5) ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    // 333 * 150 / 100 = 499.5 → truncates to 499n.
    expect(outcome.result.payoutCC).toBe(499n);
  });
});
