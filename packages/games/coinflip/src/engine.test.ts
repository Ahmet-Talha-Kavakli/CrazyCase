import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed, hashServerSeed } from '@crazycase/provably-fair';
import type { Player, RoundContext } from '@crazycase/core';
import { CoinflipEngine } from './engine';
import { coinflipResult } from './mapper';
import type { CoinflipInput } from './types';

const ALICE: Player = { id: 'user_alice', username: 'alice' };
const BOB: Player = { id: 'user_bob', username: 'bob' };
const engine = new CoinflipEngine();

async function buildContext(
  input: CoinflipInput,
  bet: bigint,
  nonce: number,
  players: [Player, Player] = [ALICE, BOB],
): Promise<RoundContext<CoinflipInput>> {
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  return {
    roundId: `coinflip-${nonce}`,
    gameType: 'coinflip',
    players,
    bets: { [players[0].id]: bet, [players[1].id]: bet },
    seeds: { serverSeed, serverSeedHash, clientSeed: 'test', nonce },
    input,
    startedAt: Date.now(),
  };
}

describe('CoinflipEngine.validateBet', () => {
  it('accepts a valid bet on T', () => {
    const result = engine.validateBet(ALICE, 100n, {
      creatorId: ALICE.id,
      creatorSide: 'T',
      betCC: 100n,
    });
    expect(result.valid).toBe(true);
  });

  it('accepts a valid bet on CT', () => {
    const result = engine.validateBet(ALICE, 500n, {
      creatorId: ALICE.id,
      creatorSide: 'CT',
      betCC: 500n,
    });
    expect(result.valid).toBe(true);
  });

  it('rejects when wager and input.betCC disagree', () => {
    const result = engine.validateBet(ALICE, 100n, {
      creatorId: ALICE.id,
      creatorSide: 'T',
      betCC: 200n,
    });
    expect(result.valid).toBe(false);
  });

  it('rejects bet below minimum', () => {
    const result = engine.validateBet(ALICE, 1n, {
      creatorId: ALICE.id,
      creatorSide: 'T',
      betCC: 1n,
    });
    expect(result.valid).toBe(false);
  });

  it('rejects bet above maximum', () => {
    const result = engine.validateBet(ALICE, 1_000_000_000n, {
      creatorId: ALICE.id,
      creatorSide: 'T',
      betCC: 1_000_000_000n,
    });
    expect(result.valid).toBe(false);
  });

  it('rejects an invalid side', () => {
    const result = engine.validateBet(ALICE, 100n, {
      creatorId: ALICE.id,
      // @ts-expect-error — exercising runtime guard
      creatorSide: 'X',
      betCC: 100n,
    });
    expect(result.valid).toBe(false);
  });
});

describe('CoinflipEngine.computeOutcome', () => {
  it('pays the winner exactly 1.90× their bet by default (5% house edge on pot)', async () => {
    const ctx = await buildContext({ creatorId: ALICE.id, creatorSide: 'T', betCC: 1000n }, 1000n, 1);
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.payoutCC).toBe(1900n);
    // Total credited across all players equals the winner's payout — the
    // missing 100 CC (vs the 2000 CC pot) is the house take.
    const totalCredited = Object.values(outcome.payouts).reduce((s, v) => s + v, 0n);
    expect(totalCredited).toBe(1900n);
  });

  it('routes the payout to the creator when their side wins', async () => {
    // Find a nonce where the HMAC produces T.
    let ctx: RoundContext<CoinflipInput> | null = null;
    for (let nonce = 0; nonce < 200 && ctx === null; nonce++) {
      const probe = await buildContext({ creatorId: ALICE.id, creatorSide: 'T', betCC: 500n }, 500n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (coinflipResult(rng) === 'T') ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.winnerSide).toBe('T');
    expect(outcome.result.winnerId).toBe(ALICE.id);
    expect(outcome.payouts[ALICE.id]).toBe(950n);
    expect(outcome.payouts[BOB.id]).toBe(0n);
  });

  it('routes the payout to the opponent when their side wins', async () => {
    // Find a nonce where the HMAC produces CT (Alice picked T, so Bob wins).
    let ctx: RoundContext<CoinflipInput> | null = null;
    for (let nonce = 0; nonce < 200 && ctx === null; nonce++) {
      const probe = await buildContext({ creatorId: ALICE.id, creatorSide: 'T', betCC: 500n }, 500n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      if (coinflipResult(rng) === 'CT') ctx = probe;
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.winnerSide).toBe('CT');
    expect(outcome.result.winnerId).toBe(BOB.id);
    expect(outcome.payouts[BOB.id]).toBe(950n);
    expect(outcome.payouts[ALICE.id]).toBe(0n);
  });

  it('is deterministic for the same context', async () => {
    const ctx = await buildContext({ creatorId: ALICE.id, creatorSide: 'T', betCC: 1000n }, 1000n, 99);
    const a = await engine.computeOutcome(ctx);
    const b = await engine.computeOutcome(ctx);
    expect(a.result.winnerSide).toBe(b.result.winnerSide);
    expect(a.result.winnerId).toBe(b.result.winnerId);
    expect(a.rngRaw).toBe(b.rngRaw);
  });

  it('throws when only one player is in the context', async () => {
    const serverSeed = await createServerSeed();
    const serverSeedHash = await hashServerSeed(serverSeed);
    const lonely: RoundContext<CoinflipInput> = {
      roundId: 'lonely',
      gameType: 'coinflip',
      players: [ALICE],
      bets: { [ALICE.id]: 100n },
      seeds: { serverSeed, serverSeedHash, clientSeed: 'lonely', nonce: 1 },
      input: { creatorId: ALICE.id, creatorSide: 'T', betCC: 100n },
      startedAt: Date.now(),
    };
    await expect(engine.computeOutcome(lonely)).rejects.toThrow(/exactly 2 players/);
  });

  it('throws when the two players bet different amounts', async () => {
    const serverSeed = await createServerSeed();
    const serverSeedHash = await hashServerSeed(serverSeed);
    const mismatched: RoundContext<CoinflipInput> = {
      roundId: 'mismatch',
      gameType: 'coinflip',
      players: [ALICE, BOB],
      bets: { [ALICE.id]: 100n, [BOB.id]: 200n },
      seeds: { serverSeed, serverSeedHash, clientSeed: 'mismatch', nonce: 1 },
      input: { creatorId: ALICE.id, creatorSide: 'T', betCC: 100n },
      startedAt: Date.now(),
    };
    await expect(engine.computeOutcome(mismatched)).rejects.toThrow(/same amount/);
  });

  it('throws when creatorId does not match any seated player', async () => {
    const ctx = await buildContext(
      { creatorId: 'ghost', creatorSide: 'T', betCC: 100n },
      100n,
      1,
    );
    await expect(engine.computeOutcome(ctx)).rejects.toThrow(/does not match/);
  });

  it('embeds rngRaw and roundId for audit', async () => {
    const ctx = await buildContext({ creatorId: ALICE.id, creatorSide: 'CT', betCC: 100n }, 100n, 7);
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.rngRaw).toMatch(/^[0-9a-f]{64}$/);
    expect(outcome.roundId).toBe(ctx.roundId);
  });

  it('respects a custom payout multiplier (no house edge)', async () => {
    const fair = new CoinflipEngine({ payoutMultiplierBp: 200 });
    const ctx = await buildContext({ creatorId: ALICE.id, creatorSide: 'T', betCC: 250n }, 250n, 3);
    const outcome = await fair.computeOutcome(ctx);
    expect(outcome.result.payoutCC).toBe(500n);
  });

  it('records rngParity matching the winning side', async () => {
    const ctx = await buildContext({ creatorId: ALICE.id, creatorSide: 'T', betCC: 100n }, 100n, 11);
    const outcome = await engine.computeOutcome(ctx);
    const expectedSide = outcome.result.rngParity === 0 ? 'T' : 'CT';
    expect(outcome.result.winnerSide).toBe(expectedSide);
  });
});
