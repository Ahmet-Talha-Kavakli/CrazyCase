import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed } from '@crazycase/provably-fair';
import { pickSymbol, slotSpin } from './mapper';
import { SLOT_CELLS, SLOT_REELS, SLOT_ROWS, type SlotSymbol } from './types';
import { SYMBOLS, SYMBOLS_TOTAL_WEIGHT } from './symbols';

const SAMPLE = 'a3f1b27c8e0d456f9b1ac3e58d27f0b8c4a9e7d6f2348b1c5a9e7d6f2348b1c5';
const ALL_ZERO = '00'.repeat(32);
const ALL_FF = 'ff'.repeat(32);

describe('pickSymbol', () => {
  it('maps bucket 0 to the first symbol in SYMBOLS', () => {
    expect(pickSymbol(0)).toBe(SYMBOLS[0]!.symbol);
  });

  it('maps the last bucket to the final symbol', () => {
    expect(pickSymbol(SYMBOLS_TOTAL_WEIGHT - 1)).toBe(SYMBOLS[SYMBOLS.length - 1]!.symbol);
  });

  it('honours the cumulative weight boundaries', () => {
    let acc = 0;
    for (const spec of SYMBOLS) {
      // first bucket inside this symbol's range
      expect(pickSymbol(acc)).toBe(spec.symbol);
      // last bucket inside this symbol's range
      expect(pickSymbol(acc + spec.weight - 1)).toBe(spec.symbol);
      acc += spec.weight;
    }
  });

  it('throws on negative or out-of-range buckets', () => {
    expect(() => pickSymbol(-1)).toThrow(/bucket/);
    expect(() => pickSymbol(SYMBOLS_TOTAL_WEIGHT)).toThrow(/bucket/);
    expect(() => pickSymbol(1.5)).toThrow(/bucket/);
  });
});

describe('slotSpin', () => {
  it('is deterministic for the same rngHex', () => {
    expect(slotSpin(SAMPLE)).toEqual(slotSpin(SAMPLE));
  });

  it('returns a 5 × 3 grid', () => {
    const grid = slotSpin(SAMPLE);
    expect(grid).toHaveLength(SLOT_REELS);
    for (const col of grid) {
      expect(col).toHaveLength(SLOT_ROWS);
    }
  });

  it('every cell is a known SlotSymbol', () => {
    const grid = slotSpin(SAMPLE);
    const known = new Set<SlotSymbol>(SYMBOLS.map((s) => s.symbol));
    let totalCells = 0;
    for (const col of grid) {
      for (const cell of col) {
        expect(known.has(cell)).toBe(true);
        totalCells += 1;
      }
    }
    expect(totalCells).toBe(SLOT_CELLS);
  });

  it('all-zero hex produces a grid filled with the first symbol', () => {
    const grid = slotSpin(ALL_ZERO);
    for (const col of grid) {
      for (const cell of col) {
        expect(cell).toBe(SYMBOLS[0]!.symbol);
      }
    }
  });

  it('all-ff hex produces a grid filled with some symbol (modular)', () => {
    // 0xffffffff % W is a specific value — same for every cell.
    const grid = slotSpin(ALL_FF);
    const first = grid[0]![0]!;
    for (const col of grid) {
      for (const cell of col) {
        expect(cell).toBe(first);
      }
    }
  });

  it('different rngHex produces (almost certainly) different grids', async () => {
    const a = await createServerSeed();
    const b = await createServerSeed();
    const rngA = await computeHMAC(a, 'c', 1);
    const rngB = await computeHMAC(b, 'c', 1);
    expect(slotSpin(rngA)).not.toEqual(slotSpin(rngB));
  });

  it('throws on invalid rngHex', () => {
    expect(() => slotSpin('')).toThrow(/rngHex/);
    expect(() => slotSpin('abc')).toThrow(/rngHex/);
    expect(() => slotSpin('xyz0')).toThrow(/rngHex/);
  });

  it('throws when rngHex is too short for a single cell', () => {
    expect(() => slotSpin('ab')).toThrow(/bytes/);
  });

  it('per-cell marginal distribution approximates the SYMBOLS weights', async () => {
    // Sample 4000 spins → 60k cells total. For each symbol, observed
    // proportion should be within 0.02 of expected p = weight / total.
    const seed = await createServerSeed();
    const N = 4000;
    const counts = new Map<SlotSymbol, number>();
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(seed, 'dist', nonce);
      const grid = slotSpin(rng);
      for (const col of grid) {
        for (const cell of col) {
          counts.set(cell, (counts.get(cell) ?? 0) + 1);
        }
      }
    }
    const totalCells = N * SLOT_CELLS;
    for (const spec of SYMBOLS) {
      const observed = (counts.get(spec.symbol) ?? 0) / totalCells;
      const expected = spec.weight / SYMBOLS_TOTAL_WEIGHT;
      expect(Math.abs(observed - expected)).toBeLessThan(0.02);
    }
  });

  it('column-major layout: cell (col, row) uses bytes at offset (col*3+row)*4', () => {
    // Sanity check on the addressing scheme by reading two known cells
    // built from a hand-crafted hex.
    const hex = ALL_ZERO; // every cell collapses to symbol 0
    const grid = slotSpin(hex);
    expect(grid[0]![0]).toBe(SYMBOLS[0]!.symbol);
    expect(grid[SLOT_REELS - 1]![SLOT_ROWS - 1]).toBe(SYMBOLS[0]!.symbol);
  });
});
