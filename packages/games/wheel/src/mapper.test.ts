import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed } from '@crazycase/provably-fair';
import { WHEEL_SEGMENTS, WHEEL_SIZE, colorAtSegment, wheelRoll } from './mapper';
import type { WheelColor } from './types';

describe('WHEEL_SEGMENTS', () => {
  it('has exactly 30 segments', () => {
    expect(WHEEL_SEGMENTS.length).toBe(30);
    expect(WHEEL_SIZE).toBe(30);
  });

  it('contains the canonical distribution (18Y / 8R / 3B / 1G)', () => {
    const counts: Record<WheelColor, number> = { yellow: 0, red: 0, blue: 0, gold: 0 };
    for (const c of WHEEL_SEGMENTS) counts[c]++;
    expect(counts).toEqual({ yellow: 18, red: 8, blue: 3, gold: 1 });
  });

  it('contains exactly one gold segment', () => {
    const golds = WHEEL_SEGMENTS.filter((c) => c === 'gold');
    expect(golds.length).toBe(1);
  });

  it('uses only the four canonical colours', () => {
    const allowed: ReadonlySet<WheelColor> = new Set(['yellow', 'red', 'blue', 'gold']);
    for (const c of WHEEL_SEGMENTS) {
      expect(allowed.has(c)).toBe(true);
    }
  });

  it('spreads rare colours — no two adjacent non-yellow colours of the same kind', () => {
    // Rare colours (red/blue/gold) shouldn't cluster — sanity check the spread.
    for (let i = 0; i < WHEEL_SEGMENTS.length; i++) {
      const a = WHEEL_SEGMENTS[i]!;
      const b = WHEEL_SEGMENTS[(i + 1) % WHEEL_SEGMENTS.length]!;
      if (a !== 'yellow' && b !== 'yellow') {
        // Two non-yellow neighbours is fine, but the same rare colour back-to-back
        // would betray a clustered layout.
        expect(a).not.toBe(b);
      }
    }
  });
});

describe('wheelRoll', () => {
  it('is deterministic for the same rngHex', () => {
    const hex = 'a3f1b27c8e0d456f9b1ac3e58d27f0b8c4a9e7d6f2348b1c5a9e7d6f2348b1c5';
    const a = wheelRoll(hex);
    const b = wheelRoll(hex);
    expect(a).toEqual(b);
  });

  it('returns a segment in [0, 29] and the matching colour', () => {
    const hex = 'ffffffff' + '0'.repeat(56);
    const { segment, color } = wheelRoll(hex);
    expect(segment).toBeGreaterThanOrEqual(0);
    expect(segment).toBeLessThan(WHEEL_SIZE);
    expect(color).toBe(WHEEL_SEGMENTS[segment]);
  });

  it('throws on short input', () => {
    expect(() => wheelRoll('abc')).toThrow(/at least 8/);
  });

  it('throws on non-string input', () => {
    // @ts-expect-error testing runtime guard
    expect(() => wheelRoll(null)).toThrow();
  });

  it('hex 00000000 lands on segment 0 (yellow)', () => {
    expect(wheelRoll('00000000' + 'a'.repeat(56))).toEqual({ segment: 0, color: 'yellow' });
  });

  it('hex 0000000f lands on segment 15 (gold)', () => {
    expect(wheelRoll('0000000f' + 'a'.repeat(56))).toEqual({ segment: 15, color: 'gold' });
  });

  it('distribution over 6000 rolls is within tolerance (yellow ~60%, red ~26.7%, blue ~10%, gold ~3.3%)', async () => {
    const serverSeed = await createServerSeed();
    const counts: Record<WheelColor, number> = { yellow: 0, red: 0, blue: 0, gold: 0 };
    const N = 6000;
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(serverSeed, 'distribution-test', nonce);
      const { color } = wheelRoll(rng);
      counts[color]++;
    }
    const yellow = counts.yellow / N;
    const red = counts.red / N;
    const blue = counts.blue / N;
    const gold = counts.gold / N;
    // ±0.05 is comfortably > 3σ for n=6000 at these probabilities (largest σ
    // is yellow at ~√(0.6·0.4/6000) ≈ 0.0063 → 3σ ≈ 0.019).
    expect(Math.abs(yellow - 18 / 30)).toBeLessThan(0.05);
    expect(Math.abs(red - 8 / 30)).toBeLessThan(0.04);
    expect(Math.abs(blue - 3 / 30)).toBeLessThan(0.03);
    expect(Math.abs(gold - 1 / 30)).toBeLessThan(0.02);
  });

  it('low-nibble sweep matches the segment table exactly', () => {
    // Sweep 0..29 — first 8 hex chars map directly via modulo to the segment index.
    for (let i = 0; i < WHEEL_SIZE; i++) {
      const hex = i.toString(16).padStart(8, '0') + '0'.repeat(56);
      const { segment, color } = wheelRoll(hex);
      expect(segment).toBe(i);
      expect(color).toBe(WHEEL_SEGMENTS[i]);
    }
  });

  it('higher-bits do not change segment for the same low-32-bit pattern', () => {
    // The mapper only reads the first 8 hex chars; the rest is ignored.
    const a = wheelRoll('0000000f' + '0'.repeat(56));
    const b = wheelRoll('0000000f' + 'f'.repeat(56));
    expect(a).toEqual(b);
  });
});

describe('colorAtSegment', () => {
  it('returns the colour at every segment', () => {
    for (let i = 0; i < WHEEL_SIZE; i++) {
      expect(colorAtSegment(i)).toBe(WHEEL_SEGMENTS[i]);
    }
  });

  it('throws on out-of-range segments', () => {
    expect(() => colorAtSegment(-1)).toThrow();
    expect(() => colorAtSegment(30)).toThrow();
    expect(() => colorAtSegment(1.5)).toThrow();
  });
});
