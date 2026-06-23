import { describe, expect, it } from 'vitest';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import type { Player, RoundContext } from '@crazycase/core';
import { LavaEngine } from './engine';
import { lavaLayoutFromHex } from './mapper';
import { BOARD_SIZE, type LavaInput } from './types';

const ALICE: Player = { id: 'user_alice', username: 'alice' };
const engine = new LavaEngine();

async function buildContext(
  input: LavaInput,
  bet: bigint,
  nonce: number,
): Promise<RoundContext<LavaInput>> {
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
  it('accepts a valid pick', () => {
    const result = engine.validateBet(ALICE, 100n, { betCC: 100n, cellIndex: 3 });
    expect(result.valid).toBe(true);
  });

  it('rejects wager mismatching betCC', () => {
    expect(engine.validateBet(ALICE, 50n, { betCC: 100n, cellIndex: 0 }).valid).toBe(false);
  });

  it('rejects bet below minimum', () => {
    expect(engine.validateBet(ALICE, 1n, { betCC: 1n, cellIndex: 0 }).valid).toBe(false);
  });

  it('rejects bet above maximum', () => {
    expect(engine.validateBet(ALICE, 1_000_000_000n, { betCC: 1_000_000_000n, cellIndex: 0 }).valid).toBe(false);
  });

  it('rejects cellIndex out of range', () => {
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, cellIndex: BOARD_SIZE }).valid).toBe(false);
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, cellIndex: -1 }).valid).toBe(false);
  });

  it('rejects non-integer cellIndex', () => {
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, cellIndex: 1.5 }).valid).toBe(false);
  });
});

describe('LavaEngine.computeOutcome', () => {
  it('survives when picked cell is not lava', async () => {
    // Pick a guaranteed safe cell by inspecting the layout first.
    const ctx0 = await buildContext({ betCC: 1000n, cellIndex: 0 }, 1000n, 1);
    const rng = await computeHMAC(ctx0.seeds.serverSeed, ctx0.seeds.clientSeed, ctx0.seeds.nonce);
    const layout = lavaLayoutFromHex(rng);
    const safeCell = [...Array(BOARD_SIZE).keys()].find((i) => !layout.lavaCells.includes(i))!;
    const ctx = { ...ctx0, input: { betCC: 1000n, cellIndex: safeCell } };
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.survived).toBe(true);
    expect(outcome.payouts[ALICE.id]).toBe(1000n);
  });

  it('busts when picked cell is lava', async () => {
    const ctx0 = await buildContext({ betCC: 1000n, cellIndex: 0 }, 1000n, 1);
    const rng = await computeHMAC(ctx0.seeds.serverSeed, ctx0.seeds.clientSeed, ctx0.seeds.nonce);
    const layout = lavaLayoutFromHex(rng);
    const lavaCell = layout.lavaCells[0]!;
    const ctx = { ...ctx0, input: { betCC: 1000n, cellIndex: lavaCell } };
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.survived).toBe(false);
    expect(outcome.payouts[ALICE.id]).toBe(0n);
  });

  it('embeds rngRaw and roundId for audit', async () => {
    const ctx = await buildContext({ betCC: 100n, cellIndex: 0 }, 100n, 1);
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.rngRaw).toMatch(/^[0-9a-f]{64}$/);
    expect(outcome.roundId).toBe(ctx.roundId);
  });
});
