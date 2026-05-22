import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed } from '@crazycase/provably-fair';
import { TOWER_DIFFICULTY_CONFIG } from './config';
import { towerLayout } from './mapper';

const SAMPLE_HEX = 'a3f1b27c8e0d456f9b1ac3e58d27f0b8c4a9e7d6f2348b1c5a9e7d6f2348b1c5';

describe('towerLayout', () => {
  it('is deterministic for the same (rngHex, difficulty) pair', () => {
    expect(towerLayout(SAMPLE_HEX, 'easy')).toEqual(towerLayout(SAMPLE_HEX, 'easy'));
    expect(towerLayout(SAMPLE_HEX, 'master')).toEqual(towerLayout(SAMPLE_HEX, 'master'));
  });

  it('returns the correct shape: rows × minesPerRow for every difficulty', () => {
    for (const d of ['easy', 'medium', 'hard', 'master'] as const) {
      const cfg = TOWER_DIFFICULTY_CONFIG[d];
      const layout = towerLayout(SAMPLE_HEX, d);
      expect(layout).toHaveLength(cfg.rows);
      for (const row of layout) {
        expect(row).toHaveLength(cfg.minesPerRow);
        expect(new Set(row).size).toBe(cfg.minesPerRow);
      }
    }
  });

  it('every column index is within [0, cols)', () => {
    for (const d of ['easy', 'medium', 'hard', 'master'] as const) {
      const cfg = TOWER_DIFFICULTY_CONFIG[d];
      const layout = towerLayout(SAMPLE_HEX, d);
      for (const row of layout) {
        for (const col of row) {
          expect(col).toBeGreaterThanOrEqual(0);
          expect(col).toBeLessThan(cfg.cols);
        }
      }
    }
  });

  it('returns each row sorted ascending', async () => {
    const seed = await createServerSeed();
    for (let nonce = 0; nonce < 20; nonce++) {
      const rng = await computeHMAC(seed, 'sorted-test', nonce);
      const layout = towerLayout(rng, 'master');
      for (const row of layout) {
        const sorted = [...row].sort((a, b) => a - b);
        expect(row).toEqual(sorted);
      }
    }
  });

  it('different difficulties produce different layouts from the same hex', () => {
    const a = towerLayout(SAMPLE_HEX, 'easy');
    const b = towerLayout(SAMPLE_HEX, 'medium');
    // Shape alone differs; this also catches accidental shared state.
    expect(a[0]?.length).toBe(1);
    expect(b[0]?.length).toBe(1);
    // The numeric layouts are not required to differ at every row but very
    // likely differ at at least one row across the 8 rows.
    const allEqual = a.every((row, i) => row.length === (b[i]?.length ?? -1) && row.every((c, j) => c === b[i]?.[j]));
    expect(allEqual).toBe(false);
  });

  it('hard (2 cols, 1 mine): every row contains exactly one column index in {0,1}', () => {
    const layout = towerLayout(SAMPLE_HEX, 'hard');
    for (const row of layout) {
      expect(row).toHaveLength(1);
      expect([0, 1]).toContain(row[0]);
    }
  });

  it('master (3 cols, 2 mines): every row leaves exactly one safe column', () => {
    const layout = towerLayout(SAMPLE_HEX, 'master');
    for (const row of layout) {
      expect(row).toHaveLength(2);
      const safeColumns = [0, 1, 2].filter((c) => !row.includes(c));
      expect(safeColumns).toHaveLength(1);
    }
  });

  it('different rngHex produces different layouts (collisions are vanishingly rare)', async () => {
    const seedA = await createServerSeed();
    const seedB = await createServerSeed();
    const rngA = await computeHMAC(seedA, 'differ', 1);
    const rngB = await computeHMAC(seedB, 'differ', 1);
    expect(towerLayout(rngA, 'easy')).not.toEqual(towerLayout(rngB, 'easy'));
  });

  it('per-row independence: changing one row does not lock subsequent rows', async () => {
    // Run many seeds. For each difficulty count how often the mine is in each
    // column on row 0 vs row 4. If the cursor walked correctly, the
    // distributions should be similar to uniform.
    const N = 1500;
    const seed = await createServerSeed();
    const counts0 = [0, 0, 0, 0];
    const counts4 = [0, 0, 0, 0];
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(seed, 'independence', nonce);
      const layout = towerLayout(rng, 'easy');
      const c0 = layout[0]?.[0];
      const c4 = layout[4]?.[0];
      if (c0 !== undefined) counts0[c0]! += 1;
      if (c4 !== undefined) counts4[c4]! += 1;
    }
    const expected = N / 4;
    for (const c of [...counts0, ...counts4]) {
      expect(c).toBeGreaterThan(expected * 0.7);
      expect(c).toBeLessThan(expected * 1.3);
    }
  });

  it('distribution: each column appears as a mine roughly equally often (hard, N=2000)', async () => {
    const seed = await createServerSeed();
    const N = 2000;
    const counts = [0, 0];
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(seed, 'distribution-hard', nonce);
      const layout = towerLayout(rng, 'hard');
      for (const row of layout) {
        const c = row[0];
        if (c !== undefined) counts[c]! += 1;
      }
    }
    // 8 rows × N seeds = 16k mines split between 2 columns → 8k each.
    const expected = (N * 8) / 2;
    for (const c of counts) {
      expect(c).toBeGreaterThan(expected * 0.9);
      expect(c).toBeLessThan(expected * 1.1);
    }
  });

  it('throws on invalid rngHex inputs', () => {
    expect(() => towerLayout('', 'easy')).toThrow(/rngHex/);
    expect(() => towerLayout('abc', 'easy')).toThrow(/rngHex/);
    expect(() => towerLayout('xyz0', 'easy')).toThrow(/rngHex/);
  });

  it('throws on unknown difficulty', () => {
    // @ts-expect-error — runtime guard
    expect(() => towerLayout(SAMPLE_HEX, 'extreme')).toThrow();
  });
});
