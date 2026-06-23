import { describe, expect, it } from 'vitest';
import { computeHMAC } from '@crazycase/provably-fair';
import { towerLayout } from './mapper';
import { TOWER_DIFFICULTY_CONFIG, TOWER_HEIGHT } from './types';

const SEED_A = 'a'.repeat(64);
const SEED_B = 'b'.repeat(64);

describe('towerLayout', () => {
  it('returns exactly TOWER_HEIGHT traps', async () => {
    const rng = await computeHMAC(SEED_A, 'cli', 1);
    expect(towerLayout(rng, 'easy')).toHaveLength(TOWER_HEIGHT);
    expect(towerLayout(rng, 'medium')).toHaveLength(TOWER_HEIGHT);
    expect(towerLayout(rng, 'hard')).toHaveLength(TOWER_HEIGHT);
  });

  it('traps are within the difficulty width', async () => {
    const rng = await computeHMAC(SEED_A, 'cli', 1);
    for (const diff of ['easy', 'medium', 'hard'] as const) {
      const width = TOWER_DIFFICULTY_CONFIG[diff].width;
      for (const t of towerLayout(rng, diff)) {
        expect(t).toBeGreaterThanOrEqual(0);
        expect(t).toBeLessThan(width);
      }
    }
  });

  it('is deterministic', async () => {
    const rng = await computeHMAC(SEED_A, 'cli', 42);
    expect(towerLayout(rng, 'medium')).toEqual(towerLayout(rng, 'medium'));
  });

  it('different seeds produce different layouts', async () => {
    const rngA = await computeHMAC(SEED_A, 'cli', 1);
    const rngB = await computeHMAC(SEED_B, 'cli', 1);
    expect(towerLayout(rngA, 'medium')).not.toEqual(towerLayout(rngB, 'medium'));
  });

  it('throws on short input', () => {
    expect(() => towerLayout('deadbeef', 'easy')).toThrow();
  });
});
