import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed, hashServerSeed } from '@crazycase/provably-fair';
import type { Player, RoundContext } from '@crazycase/core';
import { DiceEngine } from './engine';
import {
  DICE_MAX_TARGET,
  DICE_MIN_TARGET,
  diceIsWin,
  diceMultiplier,
  diceRoll,
  floorMultiplier,
} from './mapper';
import type { DiceInput } from './types';

const ALICE: Player = { id: 'user_alice', username: 'alice' };
const engine = new DiceEngine();

async function buildContext(
  input: DiceInput,
  bet: bigint,
  nonce: number,
  clientSeed = 'dice-test',
): Promise<RoundContext<DiceInput>> {
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  return {
    roundId: `round-${nonce}`,
    gameType: 'dice',
    players: [ALICE],
    bets: { [ALICE.id]: bet },
    seeds: { serverSeed, serverSeedHash, clientSeed, nonce },
    input,
    startedAt: Date.now(),
  };
}

describe('DiceEngine.validateBet', () => {
  it('accepts a canonical 50/under bet', () => {
    const r = engine.validateBet(ALICE, 100n, { betCC: 100n, target: 50, direction: 'under' });
    expect(r.valid).toBe(true);
  });

  it('accepts an over-direction bet', () => {
    const r = engine.validateBet(ALICE, 100n, { betCC: 100n, target: 50, direction: 'over' });
    expect(r.valid).toBe(true);
  });

  it('rejects wager / betCC mismatch', () => {
    const r = engine.validateBet(ALICE, 100n, { betCC: 50n, target: 50, direction: 'under' });
    expect(r.valid).toBe(false);
  });

  it('rejects bet below minimum', () => {
    const r = engine.validateBet(ALICE, 1n, { betCC: 1n, target: 50, direction: 'under' });
    expect(r.valid).toBe(false);
  });

  it('rejects bet above maximum', () => {
    const r = engine.validateBet(ALICE, 999_999_999n, {
      betCC: 999_999_999n,
      target: 50,
      direction: 'under',
    });
    expect(r.valid).toBe(false);
  });

  it('rejects target below the floor', () => {
    expect(
      engine.validateBet(ALICE, 100n, { betCC: 100n, target: DICE_MIN_TARGET - 0.01, direction: 'under' }).valid,
    ).toBe(false);
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, target: 0, direction: 'under' }).valid).toBe(false);
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, target: -5, direction: 'under' }).valid).toBe(false);
  });

  it('rejects target above the ceiling', () => {
    expect(
      engine.validateBet(ALICE, 100n, { betCC: 100n, target: DICE_MAX_TARGET + 0.01, direction: 'under' }).valid,
    ).toBe(false);
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, target: 100, direction: 'over' }).valid).toBe(false);
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, target: 150, direction: 'under' }).valid).toBe(false);
  });

  it('accepts target right at the boundaries', () => {
    expect(
      engine.validateBet(ALICE, 100n, { betCC: 100n, target: DICE_MIN_TARGET, direction: 'under' }).valid,
    ).toBe(true);
    expect(
      engine.validateBet(ALICE, 100n, { betCC: 100n, target: DICE_MAX_TARGET, direction: 'over' }).valid,
    ).toBe(true);
  });

  it('rejects invalid direction', () => {
    // @ts-expect-error — runtime guard test
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, target: 50, direction: 'left' }).valid).toBe(false);
  });

  it('rejects NaN / Infinity target', () => {
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, target: NaN, direction: 'under' }).valid).toBe(false);
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, target: Infinity, direction: 'under' }).valid).toBe(false);
  });
});

describe('DiceEngine.computeOutcome', () => {
  it('pays out correctly on a guaranteed win (target=98, under)', async () => {
    // P(win) = 98% — find a seed where the roll is < 98.
    let ctx: RoundContext<DiceInput> | null = null;
    for (let nonce = 0; nonce < 100 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 1000n, target: 98, direction: 'under' }, 1000n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (diceIsWin(diceRoll(rng), 98, 'under')) {
        ctx = probe;
      }
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.won).toBe(true);
    const expectedMul = floorMultiplier(diceMultiplier(98, 'under'));
    expect(outcome.result.multiplier).toBe(expectedMul);
    const expectedPayout = (1000n * BigInt(Math.round(expectedMul * 100))) / 100n;
    expect(outcome.result.payoutCC).toBe(expectedPayout);
  });

  it('pays 0 on a loss', async () => {
    // target=2 under — P(win) = 2% — find a seed where roll >= 2.
    let ctx: RoundContext<DiceInput> | null = null;
    for (let nonce = 0; nonce < 500 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 1000n, target: 2, direction: 'under' }, 1000n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (!diceIsWin(diceRoll(rng), 2, 'under')) {
        ctx = probe;
      }
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.won).toBe(false);
    expect(outcome.result.payoutCC).toBe(0n);
    expect(outcome.result.multiplier).toBe(floorMultiplier(diceMultiplier(2, 'under')));
  });

  it('over-direction wins correctly (target=2, over, P=98%)', async () => {
    let ctx: RoundContext<DiceInput> | null = null;
    for (let nonce = 0; nonce < 100 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 500n, target: 2, direction: 'over' }, 500n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (diceIsWin(diceRoll(rng), 2, 'over')) ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.won).toBe(true);
    const expectedMul = floorMultiplier(diceMultiplier(2, 'over'));
    expect(outcome.result.multiplier).toBe(expectedMul);
  });

  it('multiplier at T=50 is 1.98 in either direction', async () => {
    const under = await buildContext({ betCC: 100n, target: 50, direction: 'under' }, 100n, 1);
    const over = await buildContext({ betCC: 100n, target: 50, direction: 'over' }, 100n, 2);
    const a = await engine.computeOutcome(under);
    const b = await engine.computeOutcome(over);
    expect(a.result.multiplier).toBe(1.98);
    expect(b.result.multiplier).toBe(1.98);
  });

  it('precomputeRoll matches computeOutcome.roll for the same seed', async () => {
    const ctx = await buildContext({ betCC: 100n, target: 50, direction: 'under' }, 100n, 7);
    const { roll } = await DiceEngine.precomputeRoll(
      ctx.seeds.serverSeed,
      ctx.seeds.clientSeed,
      ctx.seeds.nonce,
    );
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.roll).toBe(roll);
  });

  it('is deterministic for the same context', async () => {
    const ctx = await buildContext({ betCC: 250n, target: 65, direction: 'over' }, 250n, 42);
    const a = await engine.computeOutcome(ctx);
    const b = await engine.computeOutcome(ctx);
    expect(a.result).toEqual(b.result);
    expect(a.rngRaw).toBe(b.rngRaw);
  });

  it('embeds rngRaw and roundId for audit', async () => {
    const ctx = await buildContext({ betCC: 100n, target: 50, direction: 'under' }, 100n, 99);
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.rngRaw).toMatch(/^[0-9a-f]{64}$/);
    expect(outcome.roundId).toBe(ctx.roundId);
  });

  it('roll is always in [0, 100) regardless of (target, direction)', async () => {
    for (let nonce = 0; nonce < 50; nonce++) {
      const ctx = await buildContext({ betCC: 100n, target: 50, direction: 'under' }, 100n, nonce);
      const outcome = await engine.computeOutcome(ctx);
      expect(outcome.result.roll).toBeGreaterThanOrEqual(0);
      expect(outcome.result.roll).toBeLessThan(100);
    }
  });

  it('RTP across many rolls hovers near 99% (N=2000, T=50/under)', async () => {
    const N = 2_000;
    let wagered = 0n;
    let payout = 0n;
    const serverSeed = await createServerSeed();
    const serverSeedHash = await hashServerSeed(serverSeed);
    for (let nonce = 0; nonce < N; nonce++) {
      const ctx: RoundContext<DiceInput> = {
        roundId: `rtp-${nonce}`,
        gameType: 'dice',
        players: [ALICE],
        bets: { [ALICE.id]: 100n },
        seeds: { serverSeed, serverSeedHash, clientSeed: 'rtp', nonce },
        input: { betCC: 100n, target: 50, direction: 'under' },
        startedAt: Date.now(),
      };
      const outcome = await engine.computeOutcome(ctx);
      wagered += 100n;
      payout += outcome.result.payoutCC;
    }
    const rtp = Number(payout) / Number(wagered);
    expect(rtp).toBeGreaterThan(0.90); // generous bound — true mean is 0.99, σ ≈ 0.022 at N=2000.
    expect(rtp).toBeLessThan(1.08);
  });

  it('payout truncates to integer CC (no fractional CC paid out)', async () => {
    // Bet=101, target=33.33 under, mul ≈ 99/33.33 ≈ 2.97 — payout = 101*2.97 = 299.97 → 299.
    let ctx: RoundContext<DiceInput> | null = null;
    for (let nonce = 0; nonce < 200 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 101n, target: 33.33, direction: 'under' }, 101n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (diceIsWin(diceRoll(rng), 33.33, 'under')) ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.payoutCC).toEqual(
      (101n * BigInt(Math.round(outcome.result.multiplier * 100))) / 100n,
    );
  });
});
