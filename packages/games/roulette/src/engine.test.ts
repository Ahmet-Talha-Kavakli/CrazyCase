import { describe, expect, it } from 'vitest';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import type { Player, RoundContext } from '@crazycase/core';
import { RouletteEngine } from './engine';
import { rouletteRoll } from './mapper';
import type { RouletteInput } from './types';

const ALICE: Player = { id: 'user_alice', username: 'alice' };
const engine = new RouletteEngine();

async function buildContext(
  input: RouletteInput,
  wager: bigint,
  nonce: number,
): Promise<RoundContext<RouletteInput>> {
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  return {
    roundId: `round-${nonce}`,
    gameType: 'roulette',
    players: [ALICE],
    bets: { [ALICE.id]: wager },
    seeds: { serverSeed, serverSeedHash, clientSeed: 'test', nonce },
    input,
    startedAt: Date.now(),
  };
}

describe('RouletteEngine.validateBet', () => {
  it('accepts a single red bet', () => {
    const result = engine.validateBet(ALICE, 100n, { bets: [{ color: 'red', amountCC: 100n }] });
    expect(result.valid).toBe(true);
  });

  it('accepts multi-colour bets', () => {
    const result = engine.validateBet(ALICE, 300n, {
      bets: [
        { color: 'red', amountCC: 100n },
        { color: 'green', amountCC: 200n },
      ],
    });
    expect(result.valid).toBe(true);
  });

  it('rejects empty bets array', () => {
    const result = engine.validateBet(ALICE, 0n, { bets: [] });
    expect(result.valid).toBe(false);
  });

  it('rejects invalid colour', () => {
    const result = engine.validateBet(ALICE, 100n, {
      // @ts-expect-error runtime guard
      bets: [{ color: 'purple', amountCC: 100n }],
    });
    expect(result.valid).toBe(false);
  });

  it('rejects duplicate colour bets', () => {
    const result = engine.validateBet(ALICE, 200n, {
      bets: [
        { color: 'red', amountCC: 100n },
        { color: 'red', amountCC: 100n },
      ],
    });
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.reason).toMatch(/ikinci kez/);
  });

  it('rejects amount below minimum', () => {
    const result = engine.validateBet(ALICE, 1n, { bets: [{ color: 'red', amountCC: 1n }] });
    expect(result.valid).toBe(false);
  });

  it('rejects amount above maximum', () => {
    const huge = 100_000_000n;
    const result = engine.validateBet(ALICE, huge, { bets: [{ color: 'red', amountCC: huge }] });
    expect(result.valid).toBe(false);
  });

  it('rejects mismatched wager vs sum of bets', () => {
    const result = engine.validateBet(ALICE, 200n, {
      bets: [{ color: 'red', amountCC: 100n }],
    });
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.reason).toMatch(/toplam/);
  });
});

describe('RouletteEngine.computeOutcome', () => {
  it('pays 2× on a winning red bet', async () => {
    // Find a nonce where the wheel lands on red.
    let ctx: RoundContext<RouletteInput> | null = null;
    for (let nonce = 0; nonce < 200 && ctx === null; nonce++) {
      const probe = await buildContext({ bets: [{ color: 'red', amountCC: 1000n }] }, 1000n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (rouletteRoll(rng).color === 'red') ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.winningColor).toBe('red');
    expect(outcome.result.totalPayout).toBe(2000n);
  });

  it('pays 14× on a winning green bet', async () => {
    let ctx: RoundContext<RouletteInput> | null = null;
    for (let nonce = 0; nonce < 500 && ctx === null; nonce++) {
      const probe = await buildContext(
        { bets: [{ color: 'green', amountCC: 1000n }] },
        1000n,
        nonce,
      );
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (rouletteRoll(rng).color === 'green') ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.winningColor).toBe('green');
    expect(outcome.result.totalPayout).toBe(14000n);
  });

  it('pays 0 on a losing colour', async () => {
    let ctx: RoundContext<RouletteInput> | null = null;
    for (let nonce = 0; nonce < 200 && ctx === null; nonce++) {
      const probe = await buildContext({ bets: [{ color: 'red', amountCC: 1000n }] }, 1000n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (rouletteRoll(rng).color !== 'red') ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.winningColor).not.toBe('red');
    expect(outcome.result.totalPayout).toBe(0n);
  });

  it('aggregates payouts across multi-colour bets (only winning colour pays)', async () => {
    // Stack red 100 + black 200 + green 50. Whatever colour lands, exactly one bet wins.
    let ctx: RoundContext<RouletteInput> | null = null;
    for (let nonce = 0; nonce < 200 && ctx === null; nonce++) {
      const probe = await buildContext(
        {
          bets: [
            { color: 'red', amountCC: 100n },
            { color: 'black', amountCC: 200n },
            { color: 'green', amountCC: 50n },
          ],
        },
        350n,
        nonce,
      );
      ctx = probe;
    }
    const outcome = await engine.computeOutcome(ctx!);
    const winColor = outcome.result.winningColor;
    const expected =
      winColor === 'red' ? 200n : winColor === 'black' ? 400n : 700n; // 50*14 = 700
    expect(outcome.result.totalPayout).toBe(expected);
  });

  it('embeds rngRaw, roundId and slot for audit', async () => {
    const ctx = await buildContext({ bets: [{ color: 'red', amountCC: 100n }] }, 100n, 1);
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.rngRaw).toMatch(/^[0-9a-f]{64}$/);
    expect(outcome.roundId).toBe(ctx.roundId);
    expect(outcome.result.winningSlot).toBeGreaterThanOrEqual(0);
    expect(outcome.result.winningSlot).toBeLessThan(15);
  });

  it('is deterministic for the same context', async () => {
    const ctx = await buildContext({ bets: [{ color: 'black', amountCC: 500n }] }, 500n, 99);
    const a = await engine.computeOutcome(ctx);
    const b = await engine.computeOutcome(ctx);
    expect(a.result.winningSlot).toBe(b.result.winningSlot);
    expect(a.result.winningColor).toBe(b.result.winningColor);
    expect(a.result.totalPayout).toBe(b.result.totalPayout);
    expect(a.rngRaw).toBe(b.rngRaw);
  });

  it('reports correct gameType', () => {
    expect(engine.gameType).toBe('roulette');
  });
});
