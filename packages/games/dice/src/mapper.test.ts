import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed } from '@crazycase/provably-fair';
import {
  DICE_HOUSE_EDGE,
  DICE_MAX_TARGET,
  DICE_MIN_TARGET,
  DICE_RANGE,
  diceIsWin,
  diceMultiplier,
  diceProbability,
  diceRoll,
  floorMultiplier,
  roundTarget,
} from './mapper';

const SAMPLE_HEX = 'a3f1b27c8e0d456f9b1ac3e58d27f0b8c4a9e7d6f2348b1c5a9e7d6f2348b1c5';

describe('diceRoll', () => {
  it('is deterministic for the same rngHex', () => {
    expect(diceRoll(SAMPLE_HEX)).toBe(diceRoll(SAMPLE_HEX));
  });

  it('returns a roll in [0, 100) for many random seeds', async () => {
    const serverSeed = await createServerSeed();
    for (let nonce = 0; nonce < 200; nonce++) {
      const rng = await computeHMAC(serverSeed, 'bounds-test', nonce);
      const roll = diceRoll(rng);
      expect(roll).toBeGreaterThanOrEqual(0);
      expect(roll).toBeLessThan(DICE_RANGE);
    }
  });

  it('produces a roughly uniform distribution across 10 buckets (N=10000)', async () => {
    const serverSeed = await createServerSeed();
    const N = 10_000;
    const buckets = new Array<number>(10).fill(0);
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(serverSeed, 'uniform', nonce);
      const roll = diceRoll(rng);
      const idx = Math.min(9, Math.floor(roll / 10));
      buckets[idx] = (buckets[idx] ?? 0) + 1;
    }
    const expected = N / 10; // 1000 per bucket
    for (const c of buckets) {
      // ±15% tolerance — chi-square would pass comfortably here.
      expect(c).toBeGreaterThan(expected * 0.85);
      expect(c).toBeLessThan(expected * 1.15);
    }
  });

  it('average over many rolls approaches 50 (the mid-point)', async () => {
    const serverSeed = await createServerSeed();
    const N = 5_000;
    let sum = 0;
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(serverSeed, 'mean-test', nonce);
      sum += diceRoll(rng);
    }
    const mean = sum / N;
    // Expected mean of Uniform[0, 100) is 50. ±1.5 absolute is comfortable for N=5000.
    expect(mean).toBeGreaterThan(48.5);
    expect(mean).toBeLessThan(51.5);
  });

  it('has at most 8 fractional digits (truncation matches contract)', () => {
    const roll = diceRoll(SAMPLE_HEX);
    const str = roll.toString();
    if (str.includes('.')) {
      const fractional = str.split('.')[1] ?? '';
      expect(fractional.length).toBeLessThanOrEqual(8);
    }
  });

  it('different rngHex produces different rolls (collisions vanishingly rare)', async () => {
    const a = await computeHMAC('aa'.repeat(32), 'differ', 1);
    const b = await computeHMAC('bb'.repeat(32), 'differ', 1);
    expect(diceRoll(a)).not.toBe(diceRoll(b));
  });

  it('rejects malformed rngHex', () => {
    expect(() => diceRoll('')).toThrow(/rngHex/);
    expect(() => diceRoll('abc')).toThrow(/rngHex/);
    expect(() => diceRoll('xyz0xyz0')).toThrow(/rngHex/);
    expect(() => diceRoll('ab')).toThrow(/4 bytes/);
  });

  it('a known fixture matches the byte-for-byte derivation', () => {
    // "ffffffff..." → u32 = 0xFFFFFFFF, f = (2^32 - 1) / 2^32, roll = ~99.999999...
    // Truncated at 1e-8 grid → 99.99999976 ish; just confirm > 99.99 and < 100.
    const high = diceRoll('ff'.repeat(32));
    expect(high).toBeGreaterThan(99.99);
    expect(high).toBeLessThan(DICE_RANGE);

    // "00000000..." → roll = 0.
    const low = diceRoll('00'.repeat(32));
    expect(low).toBe(0);

    // "80000000..." → u32 = 0x80000000, f = 0.5, roll = 50.
    const mid = diceRoll('80000000' + '00'.repeat(28));
    expect(mid).toBe(50);
  });
});

describe('diceProbability & diceMultiplier', () => {
  it('matches the textbook 99/p% form across the legal range', () => {
    for (const t of [2, 5, 25, 49.5, 50, 75, 95, 98]) {
      const pUnder = diceProbability(t, 'under');
      const pOver = diceProbability(t, 'over');
      expect(pUnder).toBeCloseTo(t / 100, 10);
      expect(pOver).toBeCloseTo((100 - t) / 100, 10);
      expect(diceMultiplier(t, 'under')).toBeCloseTo(DICE_HOUSE_EDGE / pUnder, 10);
      expect(diceMultiplier(t, 'over')).toBeCloseTo(DICE_HOUSE_EDGE / pOver, 10);
    }
  });

  it('multiplier at T=50 is exactly 1.98 (mirrored under/over)', () => {
    expect(floorMultiplier(diceMultiplier(50, 'under'))).toBe(1.98);
    expect(floorMultiplier(diceMultiplier(50, 'over'))).toBe(1.98);
  });

  it('multiplier at T=2 under == multiplier at T=98 over (extremes)', () => {
    expect(diceMultiplier(2, 'under')).toBeCloseTo(diceMultiplier(98, 'over'), 10);
    expect(floorMultiplier(diceMultiplier(2, 'under'))).toBe(49.5);
  });

  it('multiplier is monotonic in probability', () => {
    // Higher target under → higher probability → lower multiplier.
    let prev = Infinity;
    for (let t = 2; t <= 98; t += 1) {
      const m = diceMultiplier(t, 'under');
      expect(m).toBeLessThan(prev);
      prev = m;
    }
  });

  it('throws when probability is 0', () => {
    // diceProbability accepts these but diceMultiplier guards against /0.
    expect(() => diceMultiplier(100, 'under')).not.toThrow(); // p = 1 — valid math
    // Manufacturing a 0 case: under with target=0.
    expect(() => diceMultiplier(0, 'under')).toThrow(/probability/);
    expect(() => diceMultiplier(100, 'over')).toThrow(/probability/);
  });
});

describe('diceIsWin', () => {
  it('strict inequality on both sides', () => {
    expect(diceIsWin(49.99, 50, 'under')).toBe(true);
    expect(diceIsWin(50, 50, 'under')).toBe(false); // tie → loss
    expect(diceIsWin(50.01, 50, 'under')).toBe(false);
    expect(diceIsWin(50.01, 50, 'over')).toBe(true);
    expect(diceIsWin(50, 50, 'over')).toBe(false); // tie → loss
    expect(diceIsWin(49.99, 50, 'over')).toBe(false);
  });

  it('roll = 0 wins under-anything', () => {
    expect(diceIsWin(0, 2, 'under')).toBe(true);
  });

  it('roll near 100 wins over-anything', () => {
    expect(diceIsWin(99.99, 98, 'over')).toBe(true);
  });
});

describe('Hi-Lo edge cases', () => {
  it('empirical win rate near the contract probability (target=50, under, N=5000)', async () => {
    const serverSeed = await createServerSeed();
    const N = 5_000;
    let wins = 0;
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(serverSeed, 'rtp', nonce);
      const roll = diceRoll(rng);
      if (diceIsWin(roll, 50, 'under')) wins += 1;
    }
    const empirical = wins / N;
    // Expected = 0.5; ±2.5% margin for N=5000.
    expect(empirical).toBeGreaterThan(0.475);
    expect(empirical).toBeLessThan(0.525);
  });

  it('RTP near 99% across 5000 trials at target=50/under', async () => {
    const serverSeed = await createServerSeed();
    const N = 5_000;
    const stake = 100n;
    const m = floorMultiplier(diceMultiplier(50, 'under'));
    let wagered = 0n;
    let returned = 0n;
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(serverSeed, 'rtp-50', nonce);
      const roll = diceRoll(rng);
      wagered += stake;
      if (diceIsWin(roll, 50, 'under')) {
        returned += (stake * BigInt(Math.round(m * 100))) / 100n;
      }
    }
    const rtp = Number(returned) / Number(wagered);
    // Theoretical 0.99. With N=5000 the 95% CI is roughly ±0.028.
    expect(rtp).toBeGreaterThan(0.93);
    expect(rtp).toBeLessThan(1.05);
  });
});

describe('roundTarget', () => {
  it('snaps floats to the nearest 0.01', () => {
    expect(roundTarget(49.999)).toBe(50);
    expect(roundTarget(49.994)).toBe(49.99);
    expect(roundTarget(49.995)).toBe(50);
    expect(roundTarget(2)).toBe(2);
    expect(roundTarget(98)).toBe(98);
  });
});

describe('bounds constants', () => {
  it('exports the documented edge & bounds', () => {
    expect(DICE_HOUSE_EDGE).toBe(0.99);
    expect(DICE_MIN_TARGET).toBe(2);
    expect(DICE_MAX_TARGET).toBe(98);
    expect(DICE_RANGE).toBe(100);
  });
});
