import { describe, expect, it } from 'vitest';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import type { Player, RoundContext } from '@crazycase/core';
import { MinesEngine } from './engine';
import { minesLayout } from './mapper';
import { floorMultiplier, minesMultiplier } from './multiplier';
import type { MinesInput } from './types';

const ALICE: Player = { id: 'user_alice', username: 'alice' };
const engine = new MinesEngine();

async function buildContext(
  input: MinesInput,
  bet: bigint,
  nonce: number,
): Promise<RoundContext<MinesInput>> {
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  return {
    roundId: `round-${nonce}`,
    gameType: 'mines',
    players: [ALICE],
    bets: { [ALICE.id]: bet },
    seeds: { serverSeed, serverSeedHash, clientSeed: 'test-client', nonce },
    input,
    startedAt: Date.now(),
  };
}

describe('MinesEngine.validateBet', () => {
  it('accepts a valid bet', () => {
    const result = engine.validateBet(ALICE, 100n, { betCC: 100n, gridSize: 5, mineCount: 3 });
    expect(result.valid).toBe(true);
  });

  it('rejects bet below minimum', () => {
    const result = engine.validateBet(ALICE, 1n, { betCC: 1n, gridSize: 5, mineCount: 3 });
    expect(result.valid).toBe(false);
  });

  it('rejects invalid gridSize', () => {
    const result = engine.validateBet(ALICE, 100n, {
      betCC: 100n,
      gridSize: 4 as unknown as 5,
      mineCount: 3,
    });
    expect(result.valid).toBe(false);
  });

  it('rejects out-of-range mineCount per grid', () => {
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, gridSize: 5, mineCount: 0 }).valid).toBe(false);
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, gridSize: 3, mineCount: 9 }).valid).toBe(false);
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, gridSize: 7, mineCount: 49 }).valid).toBe(false);
  });

  it('accepts mineCount within grid bounds', () => {
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, gridSize: 3, mineCount: 8 }).valid).toBe(true);
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, gridSize: 7, mineCount: 48 }).valid).toBe(true);
  });

  it('rejects duplicate tile in revealOrder', () => {
    const result = engine.validateBet(ALICE, 100n, {
      betCC: 100n,
      gridSize: 5,
      mineCount: 3,
      revealOrder: [0, 1, 1],
    });
    expect(result.valid).toBe(false);
  });
});

describe('MinesEngine.computeOutcome', () => {
  it('busts when the player clicks a mine — payout is 0', async () => {
    const serverSeed = 'a'.repeat(64);
    const clientSeed = 'fixed-client';
    const nonce = 7;
    const rng = await computeHMAC(serverSeed, clientSeed, nonce);
    const mines = minesLayout(rng, 5, 5);
    const firstMine = mines[0]!;

    const ctx: RoundContext<MinesInput> = {
      roundId: 'r1',
      gameType: 'mines',
      players: [ALICE],
      bets: { [ALICE.id]: 100n },
      seeds: { serverSeed, serverSeedHash: 'unused', clientSeed, nonce },
      input: { betCC: 100n, gridSize: 5, mineCount: 5, revealOrder: [firstMine] },
      startedAt: Date.now(),
    };

    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.busted).toBe(true);
    expect(outcome.result.payoutCC).toBe(0n);
  });

  it('pays out when player cashes out after safe reveals', async () => {
    const serverSeed = 'b'.repeat(64);
    const clientSeed = 'fixed-client-2';
    const nonce = 11;
    const rng = await computeHMAC(serverSeed, clientSeed, nonce);
    const mines = new Set(minesLayout(rng, 3, 5));
    const safePicks: number[] = [];
    for (let i = 0; i < 25 && safePicks.length < 3; i++) {
      if (!mines.has(i)) safePicks.push(i);
    }

    const ctx: RoundContext<MinesInput> = {
      roundId: 'r2',
      gameType: 'mines',
      players: [ALICE],
      bets: { [ALICE.id]: 1000n },
      seeds: { serverSeed, serverSeedHash: 'unused', clientSeed, nonce },
      input: {
        betCC: 1000n,
        gridSize: 5,
        mineCount: 3,
        revealOrder: safePicks,
        cashedOut: true,
      },
      startedAt: Date.now(),
    };

    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.busted).toBe(false);
    const expectedMult = floorMultiplier(minesMultiplier(3, 3, 5));
    expect(outcome.result.finalMultiplier).toBe(expectedMult);
    const expectedPayout = (1000n * BigInt(Math.round(expectedMult * 100))) / 100n;
    expect(outcome.result.payoutCC).toBe(expectedPayout);
  });

  it('refunds when no reveals and no cashout (abandoned round)', async () => {
    const ctx = await buildContext({ betCC: 500n, gridSize: 5, mineCount: 3 }, 500n, 99);
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.busted).toBe(false);
    expect(outcome.result.payoutCC).toBe(500n);
  });

  it('handles 3×3 grids', async () => {
    const serverSeed = 'c'.repeat(64);
    const clientSeed = 'cli';
    const nonce = 3;
    const rng = await computeHMAC(serverSeed, clientSeed, nonce);
    const mines = new Set(minesLayout(rng, 2, 3));
    const safePicks: number[] = [];
    for (let i = 0; i < 9 && safePicks.length < 2; i++) {
      if (!mines.has(i)) safePicks.push(i);
    }
    const ctx: RoundContext<MinesInput> = {
      roundId: 'r3',
      gameType: 'mines',
      players: [ALICE],
      bets: { [ALICE.id]: 100n },
      seeds: { serverSeed, serverSeedHash: 'unused', clientSeed, nonce },
      input: { betCC: 100n, gridSize: 3, mineCount: 2, revealOrder: safePicks, cashedOut: true },
      startedAt: Date.now(),
    };
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.busted).toBe(false);
    expect(outcome.result.payoutCC).toBeGreaterThan(0n);
  });
});
