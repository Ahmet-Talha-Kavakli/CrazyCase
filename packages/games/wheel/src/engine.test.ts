import { describe, expect, it } from 'vitest';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import type { Player, RoundContext } from '@crazycase/core';
import { WheelEngine } from './engine';
import { wheelRoll } from './mapper';
import type { WheelColor, WheelInput } from './types';

const ALICE: Player = { id: 'user_alice', username: 'alice' };
const engine = new WheelEngine();

async function buildContext(
  input: WheelInput,
  wager: bigint,
  nonce: number,
): Promise<RoundContext<WheelInput>> {
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  return {
    roundId: `round-${nonce}`,
    gameType: 'wheel',
    players: [ALICE],
    bets: { [ALICE.id]: wager },
    seeds: { serverSeed, serverSeedHash, clientSeed: 'test', nonce },
    input,
    startedAt: Date.now(),
  };
}

async function findContextForColor(
  color: WheelColor,
  input: WheelInput,
  wager: bigint,
  maxTries: number,
): Promise<RoundContext<WheelInput> | null> {
  for (let nonce = 0; nonce < maxTries; nonce++) {
    const probe = await buildContext(input, wager, nonce);
    const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
    if (wheelRoll(rng).color === color) return probe;
  }
  return null;
}

describe('WheelEngine.validateBet', () => {
  it('accepts a single yellow bet', () => {
    const result = engine.validateBet(ALICE, 100n, {
      bets: [{ color: 'yellow', amountCC: 100n }],
    });
    expect(result.valid).toBe(true);
  });

  it('accepts multi-colour bets covering all four colours', () => {
    const result = engine.validateBet(ALICE, 1000n, {
      bets: [
        { color: 'yellow', amountCC: 100n },
        { color: 'red', amountCC: 200n },
        { color: 'blue', amountCC: 300n },
        { color: 'gold', amountCC: 400n },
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
    const result = engine.validateBet(ALICE, 1n, {
      bets: [{ color: 'yellow', amountCC: 1n }],
    });
    expect(result.valid).toBe(false);
  });

  it('rejects amount above maximum', () => {
    const huge = 100_000_000n;
    const result = engine.validateBet(ALICE, huge, {
      bets: [{ color: 'gold', amountCC: huge }],
    });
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

describe('WheelEngine.computeOutcome', () => {
  it('pays 2× on a winning yellow bet', async () => {
    const ctx = await findContextForColor(
      'yellow',
      { bets: [{ color: 'yellow', amountCC: 1000n }] },
      1000n,
      200,
    );
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.winningColor).toBe('yellow');
    expect(outcome.result.totalPayout).toBe(2000n);
  });

  it('pays 5× on a winning red bet', async () => {
    const ctx = await findContextForColor(
      'red',
      { bets: [{ color: 'red', amountCC: 1000n }] },
      1000n,
      400,
    );
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.winningColor).toBe('red');
    expect(outcome.result.totalPayout).toBe(5000n);
  });

  it('pays 10× on a winning blue bet', async () => {
    const ctx = await findContextForColor(
      'blue',
      { bets: [{ color: 'blue', amountCC: 1000n }] },
      1000n,
      800,
    );
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.winningColor).toBe('blue');
    expect(outcome.result.totalPayout).toBe(10000n);
  });

  it('pays 50× on a winning gold bet', async () => {
    const ctx = await findContextForColor(
      'gold',
      { bets: [{ color: 'gold', amountCC: 1000n }] },
      1000n,
      4000,
    );
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.winningColor).toBe('gold');
    expect(outcome.result.totalPayout).toBe(50000n);
  });

  it('pays 0 on a losing colour', async () => {
    // Yellow has the highest hit rate — find a nonce that doesn't land yellow.
    let ctx: RoundContext<WheelInput> | null = null;
    for (let nonce = 0; nonce < 200 && ctx === null; nonce++) {
      const probe = await buildContext(
        { bets: [{ color: 'gold', amountCC: 1000n }] },
        1000n,
        nonce,
      );
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (wheelRoll(rng).color !== 'gold') ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.winningColor).not.toBe('gold');
    expect(outcome.result.totalPayout).toBe(0n);
  });

  it('aggregates payouts across multi-colour bets — exactly one colour pays', async () => {
    const ctx = await buildContext(
      {
        bets: [
          { color: 'yellow', amountCC: 100n },
          { color: 'red', amountCC: 200n },
          { color: 'blue', amountCC: 50n },
          { color: 'gold', amountCC: 20n },
        ],
      },
      370n,
      7,
    );
    const outcome = await engine.computeOutcome(ctx);
    const c = outcome.result.winningColor;
    const expected =
      c === 'yellow'
        ? 200n
        : c === 'red'
          ? 1000n
          : c === 'blue'
            ? 500n
            : 1000n; // gold: 20 * 50 = 1000
    expect(outcome.result.totalPayout).toBe(expected);
  });

  it('embeds rngRaw, roundId and segment for audit', async () => {
    const ctx = await buildContext({ bets: [{ color: 'yellow', amountCC: 100n }] }, 100n, 1);
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.rngRaw).toMatch(/^[0-9a-f]{64}$/);
    expect(outcome.roundId).toBe(ctx.roundId);
    expect(outcome.result.winningSegment).toBeGreaterThanOrEqual(0);
    expect(outcome.result.winningSegment).toBeLessThan(30);
  });

  it('is deterministic for the same context', async () => {
    const ctx = await buildContext({ bets: [{ color: 'red', amountCC: 500n }] }, 500n, 99);
    const a = await engine.computeOutcome(ctx);
    const b = await engine.computeOutcome(ctx);
    expect(a.result.winningSegment).toBe(b.result.winningSegment);
    expect(a.result.winningColor).toBe(b.result.winningColor);
    expect(a.result.totalPayout).toBe(b.result.totalPayout);
    expect(a.rngRaw).toBe(b.rngRaw);
  });

  it('reports correct gameType', () => {
    expect(engine.gameType).toBe('wheel');
  });
});
