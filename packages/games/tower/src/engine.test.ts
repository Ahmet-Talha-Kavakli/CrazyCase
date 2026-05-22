import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed, hashServerSeed } from '@crazycase/provably-fair';
import type { Player, RoundContext } from '@crazycase/core';
import { TOWER_DIFFICULTY_CONFIG } from './config';
import { TowerEngine } from './engine';
import { towerLayout } from './mapper';
import { floorMultiplier, towerMultiplier } from './multiplier';
import type { TowerInput } from './types';

const ALICE: Player = { id: 'user_alice', username: 'alice' };
const engine = new TowerEngine();

async function buildContext(
  input: TowerInput,
  bet: bigint,
  nonce: number,
): Promise<RoundContext<TowerInput>> {
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  return {
    roundId: `round-${nonce}`,
    gameType: 'tower',
    players: [ALICE],
    bets: { [ALICE.id]: bet },
    seeds: { serverSeed, serverSeedHash, clientSeed: 'test', nonce },
    input,
    startedAt: Date.now(),
  };
}

function safeColumnForRow(layout: number[][], row: number, cols: number): number | undefined {
  const mines = layout[row];
  if (mines === undefined) return undefined;
  for (let c = 0; c < cols; c++) if (!mines.includes(c)) return c;
  return undefined;
}

describe('TowerEngine.validateBet', () => {
  it('accepts a valid bet on easy', () => {
    const result = engine.validateBet(ALICE, 100n, { betCC: 100n, difficulty: 'easy' });
    expect(result.valid).toBe(true);
  });

  it('rejects bet below minimum', () => {
    const result = engine.validateBet(ALICE, 1n, { betCC: 1n, difficulty: 'easy' });
    expect(result.valid).toBe(false);
  });

  it('rejects bet above maximum', () => {
    const result = engine.validateBet(ALICE, 999_999_999n, {
      betCC: 999_999_999n,
      difficulty: 'easy',
    });
    expect(result.valid).toBe(false);
  });

  it('rejects unknown difficulty', () => {
    const result = engine.validateBet(ALICE, 100n, {
      betCC: 100n,
      // @ts-expect-error — runtime guard
      difficulty: 'extreme',
    });
    expect(result.valid).toBe(false);
  });

  it('rejects out-of-range column in revealOrder', () => {
    const result = engine.validateBet(ALICE, 100n, {
      betCC: 100n,
      difficulty: 'hard',
      revealOrder: [0, 5],
    });
    expect(result.valid).toBe(false);
  });

  it('rejects revealOrder longer than the tower', () => {
    const tooLong = Array.from({ length: TOWER_DIFFICULTY_CONFIG.easy.rows + 1 }, () => 0);
    const result = engine.validateBet(ALICE, 100n, {
      betCC: 100n,
      difficulty: 'easy',
      revealOrder: tooLong,
    });
    expect(result.valid).toBe(false);
  });
});

describe('TowerEngine.computeOutcome', () => {
  it('precomputeLayout matches what computeOutcome resolves', async () => {
    const ctx = await buildContext({ betCC: 100n, difficulty: 'medium' }, 100n, 7);
    const { layout } = await TowerEngine.precomputeLayout(
      ctx.seeds.serverSeed,
      ctx.seeds.clientSeed,
      ctx.seeds.nonce,
      'medium',
    );
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.layout).toEqual(layout);
  });

  it('pays out correctly on a partial safe climb + cashout (easy, 3 safe rows)', async () => {
    // Find a seed where the first 3 rows each have a safe column we can hit.
    const cfg = TOWER_DIFFICULTY_CONFIG.easy;
    let ctx: RoundContext<TowerInput> | null = null;
    for (let nonce = 0; nonce < 200 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 1000n, difficulty: 'easy' }, 1000n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      const layout = towerLayout(rng, 'easy');
      const picks = [0, 1, 2].map((r) => safeColumnForRow(layout, r, cfg.cols));
      if (picks.every((p) => p !== undefined)) {
        probe.input = {
          betCC: 1000n,
          difficulty: 'easy',
          revealOrder: picks as number[],
          cashedOut: true,
        };
        ctx = probe;
      }
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.busted).toBe(false);
    const expected = floorMultiplier(towerMultiplier(3, 'easy'));
    expect(outcome.result.finalMultiplier).toBeCloseTo(expected, 4);
    const expectedPayout = (1000n * BigInt(Math.round(expected * 100))) / 100n;
    expect(outcome.result.payoutCC).toBe(expectedPayout);
  });

  it('busts with zero payout when a pick hits a mine', async () => {
    const cfg = TOWER_DIFFICULTY_CONFIG.hard;
    let ctx: RoundContext<TowerInput> | null = null;
    for (let nonce = 0; nonce < 200 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 1000n, difficulty: 'hard' }, 1000n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      const layout = towerLayout(rng, 'hard');
      // Pick the mine column on row 0.
      const minePick = layout[0]?.[0];
      if (minePick !== undefined) {
        probe.input = {
          betCC: 1000n,
          difficulty: 'hard',
          revealOrder: [minePick],
          cashedOut: false,
        };
        ctx = probe;
      }
    }
    expect(ctx).not.toBeNull();
    void cfg;
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.busted).toBe(true);
    expect(outcome.result.payoutCC).toBe(0n);
    expect(outcome.result.finalMultiplier).toBe(1.0);
    expect(outcome.result.revealed).toHaveLength(1);
  });

  it('pays 0 when player makes safe picks but never cashes out', async () => {
    const cfg = TOWER_DIFFICULTY_CONFIG.medium;
    let ctx: RoundContext<TowerInput> | null = null;
    for (let nonce = 0; nonce < 100 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 500n, difficulty: 'medium' }, 500n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      const layout = towerLayout(rng, 'medium');
      const safe = safeColumnForRow(layout, 0, cfg.cols);
      if (safe !== undefined) {
        probe.input = {
          betCC: 500n,
          difficulty: 'medium',
          revealOrder: [safe],
          cashedOut: false,
        };
        ctx = probe;
      }
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.busted).toBe(false);
    expect(outcome.result.payoutCC).toBe(0n);
  });

  it('cashout with empty revealOrder pays nothing (cannot cash before any pick)', async () => {
    const ctx = await buildContext(
      { betCC: 1000n, difficulty: 'easy', revealOrder: [], cashedOut: true },
      1000n,
      1,
    );
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.result.payoutCC).toBe(0n);
    expect(outcome.result.finalMultiplier).toBe(1.0);
  });

  it('topping out auto-settles even without explicit cashedOut flag', async () => {
    const cfg = TOWER_DIFFICULTY_CONFIG.hard;
    let ctx: RoundContext<TowerInput> | null = null;
    for (let nonce = 0; nonce < 5000 && ctx === null; nonce++) {
      const probe = await buildContext({ betCC: 100n, difficulty: 'hard' }, 100n, nonce);
      const rng = await computeHMAC(probe.seeds.serverSeed, probe.seeds.clientSeed, nonce);
      const layout = towerLayout(rng, 'hard');
      const picks: number[] = [];
      let ok = true;
      for (let r = 0; r < cfg.rows; r++) {
        const safe = safeColumnForRow(layout, r, cfg.cols);
        if (safe === undefined) {
          ok = false;
          break;
        }
        picks.push(safe);
      }
      if (ok) {
        probe.input = {
          betCC: 100n,
          difficulty: 'hard',
          revealOrder: picks,
          // intentionally NOT setting cashedOut
        };
        ctx = probe;
      }
    }
    expect(ctx).not.toBeNull();
    const outcome = await engine.computeOutcome(ctx!);
    expect(outcome.result.busted).toBe(false);
    const expected = floorMultiplier(towerMultiplier(cfg.rows, 'hard'));
    expect(outcome.result.finalMultiplier).toBeCloseTo(expected, 4);
    expect(outcome.result.payoutCC).toBeGreaterThan(0n);
  });

  it('is deterministic for the same context', async () => {
    const ctx = await buildContext(
      { betCC: 500n, difficulty: 'medium', revealOrder: [0, 1, 2], cashedOut: true },
      500n,
      99,
    );
    const a = await engine.computeOutcome(ctx);
    const b = await engine.computeOutcome(ctx);
    expect(a.result).toEqual(b.result);
    expect(a.rngRaw).toBe(b.rngRaw);
  });

  it('embeds rngRaw and roundId for audit', async () => {
    const ctx = await buildContext({ betCC: 100n, difficulty: 'easy' }, 100n, 2);
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.rngRaw).toMatch(/^[0-9a-f]{64}$/);
    expect(outcome.roundId).toBe(ctx.roundId);
  });

  it('payouts map reflects the bettor and matches result.payoutCC', async () => {
    const ctx = await buildContext(
      { betCC: 200n, difficulty: 'easy', revealOrder: [], cashedOut: true },
      200n,
      3,
    );
    const outcome = await engine.computeOutcome(ctx);
    expect(outcome.payouts[ALICE.id]).toBe(outcome.result.payoutCC);
  });
});
