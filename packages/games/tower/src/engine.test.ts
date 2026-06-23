import { describe, expect, it } from 'vitest';
import { computeHMAC } from '@crazycase/provably-fair';
import type { Player, RoundContext } from '@crazycase/core';
import { TowerEngine } from './engine';
import { towerLayout } from './mapper';
import { floorMultiplier, towerMultiplier } from './multiplier';
import { TOWER_DIFFICULTY_CONFIG, type TowerInput } from './types';

const ALICE: Player = { id: 'user_alice', username: 'alice' };
const engine = new TowerEngine();

async function ctxFor(input: TowerInput, bet: bigint, nonce: number): Promise<RoundContext<TowerInput>> {
  return {
    roundId: `round-${nonce}`,
    gameType: 'tower',
    players: [ALICE],
    bets: { [ALICE.id]: bet },
    seeds: { serverSeed: 'a'.repeat(64), serverSeedHash: 'unused', clientSeed: 'cli', nonce },
    input,
    startedAt: Date.now(),
  };
}

describe('TowerEngine.validateBet', () => {
  it('accepts valid bet', () => {
    expect(engine.validateBet(ALICE, 100n, { betCC: 100n, difficulty: 'medium' }).valid).toBe(true);
  });
  it('rejects bet below minimum', () => {
    expect(engine.validateBet(ALICE, 1n, { betCC: 1n, difficulty: 'easy' }).valid).toBe(false);
  });
  it('rejects bad difficulty', () => {
    expect(
      engine.validateBet(ALICE, 100n, {
        betCC: 100n,
        difficulty: 'extreme' as unknown as 'hard',
      }).valid,
    ).toBe(false);
  });
  it('rejects out-of-range pick', () => {
    const width = TOWER_DIFFICULTY_CONFIG.medium.width;
    expect(
      engine.validateBet(ALICE, 100n, {
        betCC: 100n,
        difficulty: 'medium',
        picks: [width],
      }).valid,
    ).toBe(false);
  });
});

describe('TowerEngine.computeOutcome', () => {
  it('busts when pick lands on the trap row', async () => {
    const rng = await computeHMAC('a'.repeat(64), 'cli', 7);
    const traps = towerLayout(rng, 'medium');
    const ctx = await ctxFor(
      { betCC: 100n, difficulty: 'medium', picks: [traps[0]!] },
      100n,
      7,
    );
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.busted).toBe(true);
    expect(outcome.result.payoutCC).toBe(0n);
  });

  it('pays out on cashout after safe rows', async () => {
    const rng = await computeHMAC('a'.repeat(64), 'cli', 11);
    const traps = towerLayout(rng, 'medium');
    const width = TOWER_DIFFICULTY_CONFIG.medium.width;
    // pick a non-trap column for the first 3 rows
    const picks: number[] = [];
    for (let r = 0; r < 3; r++) {
      let p = 0;
      while (p === traps[r]) p = (p + 1) % width;
      picks.push(p);
    }
    const ctx = await ctxFor(
      { betCC: 1000n, difficulty: 'medium', picks, cashedOut: true },
      1000n,
      11,
    );
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.busted).toBe(false);
    const expectedMult = floorMultiplier(towerMultiplier(3, 'medium'));
    expect(outcome.result.finalMultiplier).toBe(expectedMult);
    const expectedPayout = (1000n * BigInt(Math.round(expectedMult * 100))) / 100n;
    expect(outcome.result.payoutCC).toBe(expectedPayout);
  });

  it('refunds when round is abandoned (no picks, no cashout)', async () => {
    const ctx = await ctxFor({ betCC: 500n, difficulty: 'easy' }, 500n, 99);
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.busted).toBe(false);
    expect(outcome.result.payoutCC).toBe(500n);
  });
});
