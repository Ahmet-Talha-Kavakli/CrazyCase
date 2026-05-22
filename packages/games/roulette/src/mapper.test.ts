import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed } from '@crazycase/provably-fair';
import { WHEEL_ORDER, WHEEL_SIZE, colorAtSlot, rouletteRoll } from './mapper';

describe('WHEEL_ORDER', () => {
  it('has exactly 15 slots', () => {
    expect(WHEEL_ORDER.length).toBe(15);
    expect(WHEEL_SIZE).toBe(15);
  });

  it('starts with green and alternates red/black after', () => {
    expect(WHEEL_ORDER[0]).toBe('green');
    // 14 remaining slots: 7 red, 7 black, perfect alternation starting red.
    for (let i = 1; i < WHEEL_ORDER.length; i++) {
      expect(WHEEL_ORDER[i]).toBe(i % 2 === 1 ? 'red' : 'black');
    }
  });

  it('contains 1 green, 7 red, 7 black', () => {
    const counts = { red: 0, black: 0, green: 0 };
    for (const c of WHEEL_ORDER) counts[c]++;
    expect(counts).toEqual({ red: 7, black: 7, green: 1 });
  });
});

describe('rouletteRoll', () => {
  it('is deterministic for the same rngHex', () => {
    const hex = 'a3f1b27c8e0d456f9b1ac3e58d27f0b8c4a9e7d6f2348b1c5a9e7d6f2348b1c5';
    const a = rouletteRoll(hex);
    const b = rouletteRoll(hex);
    expect(a).toEqual(b);
  });

  it('returns a slot in [0, 14] and the matching colour', () => {
    const hex = 'ffffffff' + '0'.repeat(56);
    const { slot, color } = rouletteRoll(hex);
    expect(slot).toBeGreaterThanOrEqual(0);
    expect(slot).toBeLessThan(WHEEL_SIZE);
    expect(color).toBe(WHEEL_ORDER[slot]);
  });

  it('throws on short input', () => {
    expect(() => rouletteRoll('abc')).toThrow(/at least 8/);
  });

  it('throws on non-string input', () => {
    // @ts-expect-error testing runtime guard
    expect(() => rouletteRoll(null)).toThrow();
  });

  it('hex 00000000 lands on green slot 0', () => {
    expect(rouletteRoll('00000000' + 'a'.repeat(56))).toEqual({ slot: 0, color: 'green' });
  });

  it('distribution over 5000 rolls is within industry tolerance', async () => {
    const serverSeed = await createServerSeed();
    const counts = { red: 0, black: 0, green: 0 };
    const N = 5000;
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(serverSeed, 'distribution-test', nonce);
      const { color } = rouletteRoll(rng);
      counts[color]++;
    }
    const red = counts.red / N;
    const black = counts.black / N;
    const green = counts.green / N;
    // Expected: red 7/15 ≈ 0.4667, black 7/15 ≈ 0.4667, green 1/15 ≈ 0.0667.
    // ±0.025 tolerance is roughly 3σ for n=5000.
    expect(Math.abs(red - 7 / 15)).toBeLessThan(0.025);
    expect(Math.abs(black - 7 / 15)).toBeLessThan(0.025);
    expect(Math.abs(green - 1 / 15)).toBeLessThan(0.025);
  });

  it('green hits exactly 1/15 of slot indices over uniform input', () => {
    // Sweep through 15 representative low-nibble inputs to confirm modular mapping.
    const greens: number[] = [];
    for (let i = 0; i < WHEEL_SIZE; i++) {
      const hex = i.toString(16).padStart(8, '0') + '0'.repeat(56);
      const { color } = rouletteRoll(hex);
      if (color === 'green') greens.push(i);
    }
    expect(greens).toEqual([0]);
  });
});

describe('colorAtSlot', () => {
  it('returns the colour at every slot', () => {
    for (let i = 0; i < WHEEL_SIZE; i++) {
      expect(colorAtSlot(i)).toBe(WHEEL_ORDER[i]);
    }
  });

  it('throws on out-of-range slots', () => {
    expect(() => colorAtSlot(-1)).toThrow();
    expect(() => colorAtSlot(15)).toThrow();
    expect(() => colorAtSlot(1.5)).toThrow();
  });
});
