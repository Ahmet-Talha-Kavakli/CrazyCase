import { SLOT_REELS, SLOT_ROWS, type SlotSymbol, type WinGroup } from './types';
import { MIN_WIN_COUNT, SYMBOLS, symbolMultiplier } from './symbols';

/**
 * Scan a settled 5×3 grid for matching groups and resolve them into payable
 * `WinGroup`s.
 *
 * Rules (scattered pays):
 *   - For each distinct symbol, count its occurrences anywhere on the grid.
 *   - If the count meets `MIN_WIN_COUNT` (8), the group pays a multiplier
 *     from that symbol's payout table (largest threshold ≤ count).
 *   - Multiple groups can win in the same spin — their multipliers add
 *     into `totalMultiplier`. Sweet Bonanza-style "all wins are summed".
 *
 * Output order: symbols are listed in `SYMBOLS` canonical order (common →
 * rare), so the win panel reads consistently across spins. Positions inside
 * each group are emitted in column-major order matching the grid layout
 * `grid[col][row]`.
 */
export function detectWins(grid: SlotSymbol[][]): {
  wins: WinGroup[];
  totalMultiplier: number;
} {
  if (!Array.isArray(grid) || grid.length !== SLOT_REELS) {
    throw new Error(`detectWins: grid must have ${SLOT_REELS} columns`);
  }
  for (let col = 0; col < SLOT_REELS; col++) {
    const c = grid[col];
    if (!Array.isArray(c) || c.length !== SLOT_ROWS) {
      throw new Error(`detectWins: column ${col} must have ${SLOT_ROWS} rows`);
    }
  }

  // Accumulate positions per symbol in one pass over the grid.
  const positionsBySymbol = new Map<SlotSymbol, [number, number][]>();
  for (let col = 0; col < SLOT_REELS; col++) {
    for (let row = 0; row < SLOT_ROWS; row++) {
      const sym = grid[col]![row]!;
      let list = positionsBySymbol.get(sym);
      if (list === undefined) {
        list = [];
        positionsBySymbol.set(sym, list);
      }
      list.push([col, row]);
    }
  }

  const wins: WinGroup[] = [];
  let totalMultiplier = 0;

  // Walk SYMBOLS in canonical order so the wins array is stably sorted.
  for (const spec of SYMBOLS) {
    const positions = positionsBySymbol.get(spec.symbol);
    if (positions === undefined) continue;
    const count = positions.length;
    if (count < MIN_WIN_COUNT) continue;
    const multiplier = symbolMultiplier(spec.symbol, count);
    if (multiplier <= 0) continue;
    wins.push({
      symbol: spec.symbol,
      count,
      // Freeze the positions tuple list for downstream safety.
      positions: positions.map(([c, r]) => [c, r] as const),
      multiplier,
    });
    totalMultiplier += multiplier;
  }

  return { wins, totalMultiplier };
}
