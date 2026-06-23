import { describe, it, expect } from 'vitest';
import {
  generateGrid,
  detectWins,
  tumble,
  countSymbol,
  playSpin,
  playFullSpin,
} from './engine';
import { BASE_WEIGHTS, FS_WEIGHTS, MAX_WIN_MULTIPLIER, PAYTABLE } from './config';
import { mulberry32 } from './rng';
import { COLS, ROWS, SCATTER, MULTIPLIER, type Grid, type SymbolId } from './types';

describe('grid generation', () => {
  it('produces 6×5 grid with valid symbols only', () => {
    const grid = generateGrid(BASE_WEIGHTS, mulberry32(1));
    expect(grid.length).toBe(COLS);
    for (const col of grid) {
      expect(col.length).toBe(ROWS);
      for (const sym of col) {
        expect(typeof sym).toBe('string');
        // base game never spawns multiplier
        expect(sym).not.toBe(MULTIPLIER);
      }
    }
  });

  it('is deterministic given same seed', () => {
    const a = generateGrid(BASE_WEIGHTS, mulberry32(42));
    const b = generateGrid(BASE_WEIGHTS, mulberry32(42));
    expect(a).toEqual(b);
  });
});

describe('cluster detection', () => {
  it('returns no wins on empty grid', () => {
    const grid: Grid = Array.from({ length: COLS }, () => Array(ROWS).fill('fiveseven' as SymbolId));
    // 30 fiveseven — should trigger a 12+ cluster
    const wins = detectWins(grid);
    expect(wins.length).toBe(1);
    expect(wins[0]!.symbol).toBe('fiveseven');
    expect(wins[0]!.count).toBe(30);
    expect(wins[0]!.payMultiple).toBe(PAYTABLE.fiveseven[2]);
  });

  it('ignores clusters below MIN_CLUSTER (8)', () => {
    const grid: Grid = Array.from({ length: COLS }, () => Array(ROWS).fill('p250' as SymbolId));
    // start fully then remove most
    for (let c = 0; c < COLS; c++) {
      for (let r = 0; r < ROWS; r++) {
        if (c * ROWS + r >= 7) grid[c]![r] = 'awp';
      }
    }
    // only 7 p250 → below threshold
    expect(countSymbol(grid, 'p250')).toBe(7);
    const wins = detectWins(grid);
    expect(wins.find((w) => w.symbol === 'p250')).toBeUndefined();
  });

  it('does not score scatter or multiplier as cluster', () => {
    const grid: Grid = Array.from({ length: COLS }, () => Array(ROWS).fill(SCATTER as SymbolId));
    const wins = detectWins(grid);
    expect(wins.length).toBe(0);
  });

  it('correctly identifies tier — 8-9 vs 10-11 vs 12+', () => {
    function gridWithN(sym: SymbolId, n: number): Grid {
      const g: Grid = Array.from({ length: COLS }, () => Array(ROWS).fill('m4a4' as SymbolId));
      let placed = 0;
      outer:
      for (let c = 0; c < COLS; c++) {
        for (let r = 0; r < ROWS; r++) {
          if (placed >= n) break outer;
          g[c]![r] = sym;
          placed++;
        }
      }
      return g;
    }
    expect(detectWins(gridWithN('karambit', 8))[0]!.payMultiple).toBe(PAYTABLE.karambit[0]);
    expect(detectWins(gridWithN('karambit', 11))[0]!.payMultiple).toBe(PAYTABLE.karambit[1]);
    expect(detectWins(gridWithN('karambit', 18))[0]!.payMultiple).toBe(PAYTABLE.karambit[2]);
  });
});

describe('tumble', () => {
  it('removes specified cells and refills from top', () => {
    const grid: Grid = Array.from({ length: COLS }, () => Array(ROWS).fill('ak47' as SymbolId));
    const positions = [
      { col: 0, row: 0 }, { col: 0, row: 1 },
      { col: 1, row: 2 },
    ];
    tumble(grid, positions, BASE_WEIGHTS, mulberry32(5));
    // Column 0: top 2 removed → 3 survivors + 2 new at top
    expect(grid[0]!.length).toBe(ROWS);
    // Survivors should still be 'ak47'
    expect(grid[0]!.filter((s) => s === 'ak47').length).toBeGreaterThanOrEqual(3);
  });
});

describe('playSpin', () => {
  it('returns valid result shape', () => {
    const result = playSpin({ bet: 1, mode: 'base', rng: mulberry32(123) });
    expect(result.initialGrid.length).toBe(COLS);
    expect(result.tumbles).toBeInstanceOf(Array);
    expect(typeof result.totalWin).toBe('number');
    expect(result.totalWin).toBeGreaterThanOrEqual(0);
    expect(result.totalWin).toBeLessThanOrEqual(MAX_WIN_MULTIPLIER);
  });

  it('caps total win at MAX_WIN_MULTIPLIER × bet', () => {
    // Synthetic: run many spins, ensure none exceed cap
    const rng = mulberry32(7777);
    let maxObserved = 0;
    for (let i = 0; i < 5000; i++) {
      const r = playSpin({ bet: 1, mode: 'base', rng });
      maxObserved = Math.max(maxObserved, r.totalWin);
    }
    expect(maxObserved).toBeLessThanOrEqual(MAX_WIN_MULTIPLIER);
  });

  it('FS mode allows multiplier symbols to spawn', () => {
    const rng = mulberry32(2024);
    let found = false;
    for (let i = 0; i < 200; i++) {
      const r = playSpin({ bet: 1, mode: 'freespins', rng });
      if (r.multipliersOnGrid.length > 0) { found = true; break; }
    }
    expect(found).toBe(true);
  });

  it('triggers freeSpinsTriggered when 4+ scatters in base mode', () => {
    // Construct a grid manually via internal forcedInitialGrid path.
    const grid: Grid = Array.from({ length: COLS }, () => Array(ROWS).fill('p250' as SymbolId));
    // Inject 4 scatters in known positions
    grid[0]![0] = SCATTER;
    grid[1]![0] = SCATTER;
    grid[2]![0] = SCATTER;
    grid[3]![0] = SCATTER;
    const r = playSpin({ bet: 1, mode: 'base', rng: mulberry32(1), forcedInitialGrid: grid });
    expect(r.scatterCount).toBe(4);
    expect(r.freeSpinsTriggered).toBe(true);
    expect(r.freeSpinsAwarded).toBe(10);
  });
});

describe('playFullSpin', () => {
  it('chains FS result when base spin triggers', () => {
    // Force a buy-feature spin which always triggers FS.
    const r = playFullSpin(1, 'buy', mulberry32(99));
    expect(r.freeSpins).toBeDefined();
    expect(r.freeSpins!.spins.length).toBeGreaterThanOrEqual(10);
    expect(r.totalWin).toBeGreaterThanOrEqual(0);
  });
});
