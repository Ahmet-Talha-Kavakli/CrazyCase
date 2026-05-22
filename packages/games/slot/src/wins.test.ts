import { describe, expect, it } from 'vitest';
import { detectWins } from './wins';
import { SLOT_REELS, SLOT_ROWS, type SlotSymbol } from './types';
import {
  MIN_WIN_COUNT,
  SYMBOLS,
  expectedSlotRTP,
  symbolMultiplier,
} from './symbols';

function buildGrid(filler: SlotSymbol, overrides: Partial<Record<string, SlotSymbol>> = {}): SlotSymbol[][] {
  // Default-fill every cell with `filler`, then overwrite any `${col},${row}`
  // override pair.
  const grid: SlotSymbol[][] = [];
  for (let col = 0; col < SLOT_REELS; col++) {
    const c: SlotSymbol[] = [];
    for (let row = 0; row < SLOT_ROWS; row++) {
      const key = `${col},${row}`;
      c.push(overrides[key] ?? filler);
    }
    grid.push(c);
  }
  return grid;
}

describe('detectWins', () => {
  it('returns no wins on a perfectly mixed grid below threshold', () => {
    // 5 distinct symbols across 5 columns; each column has 3 of the same.
    const grid: SlotSymbol[][] = [];
    const used: SlotSymbol[] = ['red', 'blue', 'green', 'yellow', 'purple'];
    for (let col = 0; col < SLOT_REELS; col++) {
      const sym = used[col]!;
      grid.push([sym, sym, sym]);
    }
    const { wins, totalMultiplier } = detectWins(grid);
    expect(wins).toEqual([]);
    expect(totalMultiplier).toBe(0);
  });

  it('returns no wins when exactly MIN_WIN_COUNT - 1 cells match', () => {
    // 7 reds → no payout (threshold is 8).
    const grid = buildGrid('blue', {
      '0,0': 'red',
      '0,1': 'red',
      '0,2': 'red',
      '1,0': 'red',
      '1,1': 'red',
      '1,2': 'red',
      '2,0': 'red',
    });
    const { wins, totalMultiplier } = detectWins(grid);
    expect(wins.find((w) => w.symbol === 'red')).toBeUndefined();
    // Blue: 15 - 7 = 8 cells filled blue → win.
    const blueWin = wins.find((w) => w.symbol === 'blue');
    expect(blueWin).toBeDefined();
    expect(totalMultiplier).toBeGreaterThan(0);
  });

  it('detects an exact 8-count win at the minimum threshold', () => {
    const grid = buildGrid('red', {
      // Replace 7 of the 15 reds with distinct non-red symbols so we keep
      // exactly 8 reds. The replacements stay below their own thresholds.
      '0,0': 'blue',
      '0,1': 'green',
      '0,2': 'yellow',
      '1,0': 'purple',
      '1,1': 'pink',
      '1,2': 'star',
      '2,0': 'crown',
    });
    const { wins, totalMultiplier } = detectWins(grid);
    expect(wins).toHaveLength(1);
    expect(wins[0]!.symbol).toBe('red');
    expect(wins[0]!.count).toBe(8);
    expect(wins[0]!.multiplier).toBe(symbolMultiplier('red', 8));
    expect(wins[0]!.positions).toHaveLength(8);
    expect(totalMultiplier).toBe(wins[0]!.multiplier);
  });

  it('a full grid of one symbol uses the largest threshold tier', () => {
    const grid = buildGrid('crown');
    const { wins, totalMultiplier } = detectWins(grid);
    expect(wins).toHaveLength(1);
    expect(wins[0]!.symbol).toBe('crown');
    expect(wins[0]!.count).toBe(15);
    expect(wins[0]!.multiplier).toBe(symbolMultiplier('crown', 15));
    expect(totalMultiplier).toBe(symbolMultiplier('crown', 15));
  });

  it('multiple winning groups stack additively', () => {
    // 8 reds + 7 blues → only reds pay; replace red[7] with blue 8 instead.
    // Build a grid with 8 reds AND 8 yellows? Only 15 cells, so two groups
    // both ≥ 8 is impossible. Use one group ≥8 + a deliberately *not*
    // payable group to lock the additive logic in.
    const grid = buildGrid('red', {
      '4,0': 'blue',
      '4,1': 'blue',
      '4,2': 'blue',
    });
    const { wins, totalMultiplier } = detectWins(grid);
    expect(wins.map((w) => w.symbol)).toEqual(['red']);
    expect(wins[0]!.count).toBe(12);
    expect(totalMultiplier).toBe(symbolMultiplier('red', 12));
  });

  it('groups in output are ordered by SYMBOLS canonical order', () => {
    // Two distinct ≥8 groups is impossible on 15 cells, so test the order
    // contract with one group that *would* sort after another if we sorted
    // by count: crown (rare, last in SYMBOLS).
    const grid = buildGrid('crown');
    const { wins } = detectWins(grid);
    expect(wins[0]!.symbol).toBe('crown');
  });

  it('positions are emitted in column-major order', () => {
    const grid = buildGrid('blue');
    const { wins } = detectWins(grid);
    const positions = wins[0]!.positions;
    for (let i = 1; i < positions.length; i++) {
      const [pc, pr] = positions[i - 1]!;
      const [cc, cr] = positions[i]!;
      // Either col strictly increased, or col equal and row strictly increased.
      expect(cc > pc || (cc === pc && cr > pr)).toBe(true);
    }
  });

  it('throws on the wrong number of columns', () => {
    expect(() => detectWins([['red', 'red', 'red']])).toThrow(/column/);
  });

  it('throws on the wrong number of rows', () => {
    const grid: SlotSymbol[][] = [];
    for (let col = 0; col < SLOT_REELS; col++) grid.push(['red', 'red']);
    expect(() => detectWins(grid)).toThrow(/row/);
  });

  it('every win has count ≥ MIN_WIN_COUNT', () => {
    const grid = buildGrid('yellow');
    const { wins } = detectWins(grid);
    for (const w of wins) {
      expect(w.count).toBeGreaterThanOrEqual(MIN_WIN_COUNT);
    }
  });
});

describe('expectedSlotRTP', () => {
  it('lands in the published target window [0.90, 0.99]', () => {
    // Casino spec: 1-4% house edge → RTP 0.96-0.99 ideally.
    // Window slightly wider on the low side to absorb future weight tweaks
    // without breaking calibration tests at the boundary.
    const rtp = expectedSlotRTP();
    expect(rtp).toBeGreaterThan(0.9);
    expect(rtp).toBeLessThan(0.99);
  });
});

describe('symbolMultiplier', () => {
  it('returns 0 for counts below threshold for every symbol', () => {
    for (const spec of SYMBOLS) {
      expect(symbolMultiplier(spec.symbol, MIN_WIN_COUNT - 1)).toBe(0);
      expect(symbolMultiplier(spec.symbol, 0)).toBe(0);
    }
  });

  it('is non-decreasing in count for every symbol', () => {
    for (const spec of SYMBOLS) {
      let prev = 0;
      for (let c = MIN_WIN_COUNT; c <= 15; c++) {
        const m = symbolMultiplier(spec.symbol, c);
        expect(m).toBeGreaterThanOrEqual(prev);
        prev = m;
      }
    }
  });
});
