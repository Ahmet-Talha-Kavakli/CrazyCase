/**
 * Skin Bonanza — math engine.
 *
 * Pure functions only — no I/O, no state outside arguments. All randomness
 * enters via the `rng: () => number` parameter, making spins fully
 * deterministic given a seed.
 *
 * Server-side flow (room layer):
 *   1. Build HMAC-SHA256 PRG from (server_seed, client_seed, nonce).
 *   2. Call playSpin({ bet, mode, rng }).
 *   3. If freeSpinsTriggered, call playFreeSpins() inline with same rng.
 *   4. Persist serialized result, debit/credit wallet, return to client.
 *
 * Client receives the same shape and just animates it.
 */

import {
  COLS, ROWS, MIN_CLUSTER,
  SCATTER, MULTIPLIER,
  type Grid, type SymbolId,
  type ClusterWin, type TumbleStep,
  type MultiplierTile, type SpinResult, type SpinMode, type FreeSpinsResult,
} from './types';
import {
  BASE_WEIGHTS, FS_WEIGHTS,
  PAYTABLE, scatterPay,
  ANTE_BET_SCATTER_BOOST,
  FREE_SPINS_AWARDED, FREE_SPINS_RETRIGGER, FREE_SPINS_RETRIGGER_THRESHOLD,
  MULTIPLIER_VALUES, MAX_WIN_MULTIPLIER,
} from './config';
import { weightedPick, weightedValue, type WeightMap } from './rng';

/* ─── Grid generation ────────────────────────────────────────────── */

/** Build a fresh 6×5 grid by sampling each cell independently. */
export function generateGrid(weights: WeightMap, rng: () => number): Grid {
  const grid: Grid = [];
  for (let c = 0; c < COLS; c++) {
    const col: SymbolId[] = [];
    for (let r = 0; r < ROWS; r++) {
      col.push(weightedPick(weights, rng()));
    }
    grid.push(col);
  }
  return grid;
}

/** Ante bet weights — scatter probability doubled, renormalised. */
export function anteBetWeights(): WeightMap {
  return { ...BASE_WEIGHTS, scatter: BASE_WEIGHTS.scatter * ANTE_BET_SCATTER_BOOST };
}

/** Buy-feature first-spin weights — scatter guaranteed to land 4+. */
export function buyFeatureGrid(rng: () => number): { grid: Grid; scatterCount: number } {
  // We brute-force re-roll up to N tries with ante weights; in production
  // a real bonus-buy guarantees 4+ scatters which we enforce here by
  // post-injection if natural roll doesn't hit 4.
  const ante = anteBetWeights();
  let grid = generateGrid(ante, rng);
  let scatters = countSymbol(grid, SCATTER);
  if (scatters >= 4) return { grid, scatterCount: scatters };

  // Force-inject scatters into 4 random empty cells.
  const needed = 4 - scatters;
  const candidates: { c: number; r: number }[] = [];
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS; r++) {
      if (grid[c]![r]! !== SCATTER) candidates.push({ c, r });
    }
  }
  // Shuffle candidates by RNG.
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j]!, candidates[i]!];
  }
  for (let i = 0; i < needed; i++) {
    const cell = candidates[i]!;
    grid[cell.c]![cell.r] = SCATTER;
  }
  scatters = countSymbol(grid, SCATTER);
  return { grid, scatterCount: scatters };
}

/* ─── Cluster (scatter-pays) detection ──────────────────────────── */

/** Count cells of a given symbol in the grid. */
export function countSymbol(grid: Grid, sym: SymbolId): number {
  let n = 0;
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS; r++) {
      if (grid[c]![r] === sym) n++;
    }
  }
  return n;
}

/** Pay multiple for N copies of a non-scatter, non-multiplier symbol. */
function payMultipleFor(symbol: SymbolId, count: number): number {
  if (symbol === SCATTER || symbol === MULTIPLIER) return 0;
  if (count < MIN_CLUSTER) return 0;
  const tiers = PAYTABLE[symbol as keyof typeof PAYTABLE];
  if (!tiers) return 0;
  const [t8, t10, t12] = tiers;
  if (count >= 12) return t12;
  if (count >= 10) return t10;
  return t8;
}

/** Detect all paying clusters on the grid. Adjacency does NOT matter. */
export function detectWins(grid: Grid): ClusterWin[] {
  const buckets = new Map<SymbolId, { col: number; row: number }[]>();
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS; r++) {
      const sym = grid[c]![r]!;
      if (sym === SCATTER || sym === MULTIPLIER) continue;
      let arr = buckets.get(sym);
      if (!arr) { arr = []; buckets.set(sym, arr); }
      arr.push({ col: c, row: r });
    }
  }
  const wins: ClusterWin[] = [];
  for (const [sym, positions] of buckets) {
    if (positions.length >= MIN_CLUSTER) {
      wins.push({
        symbol: sym,
        count: positions.length,
        positions,
        payMultiple: payMultipleFor(sym, positions.length),
      });
    }
  }
  return wins;
}

/* ─── Tumble / cascade ──────────────────────────────────────────── */

/**
 * Remove `positions` cells (set to null) then collapse each column —
 * remaining cells fall to the bottom, new cells are sampled at the top.
 * Mutates `grid` and returns the same reference for fluency.
 */
export function tumble(
  grid: Grid,
  positions: { col: number; row: number }[],
  weights: WeightMap,
  rng: () => number,
): void {
  // 1) Mark removed cells with `null` (typed cheat via `unknown`).
  const removedByCol = new Map<number, Set<number>>();
  for (const p of positions) {
    let s = removedByCol.get(p.col);
    if (!s) { s = new Set(); removedByCol.set(p.col, s); }
    s.add(p.row);
  }
  // 2) Per column: filter survivors keeping their order, then prepend new symbols.
  for (let c = 0; c < COLS; c++) {
    const removed = removedByCol.get(c);
    if (!removed || removed.size === 0) continue;
    const survivors: SymbolId[] = [];
    for (let r = 0; r < ROWS; r++) {
      if (!removed.has(r)) survivors.push(grid[c]![r]!);
    }
    const need = ROWS - survivors.length;
    const newOnes: SymbolId[] = [];
    for (let i = 0; i < need; i++) {
      newOnes.push(weightedPick(weights, rng()));
    }
    // Bottom of column = highest row index in our layout; survivors stick to
    // bottom, new symbols sit on top.
    grid[c] = [...newOnes, ...survivors];
  }
}

/* ─── Multiplier tile lifecycle (free spins only) ────────────────── */

/** Find multiplier tile positions on a grid and read their values. */
function findMultipliers(grid: Grid, valueMap: Map<string, number>): MultiplierTile[] {
  const out: MultiplierTile[] = [];
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS; r++) {
      if (grid[c]![r] === MULTIPLIER) {
        const key = `${c}:${r}`;
        out.push({ col: c, row: r, value: valueMap.get(key) ?? 0 });
      }
    }
  }
  return out;
}

/* ─── Core spin: one round, all tumbles ─────────────────────────── */

interface InternalSpinArgs {
  bet: number;
  mode: SpinMode;
  rng: () => number;
  /** Pre-built initial grid (used by buy-feature to inject scatters). */
  forcedInitialGrid?: Grid;
}

function clampToMaxWin(pay: number): number {
  return Math.min(pay, MAX_WIN_MULTIPLIER);
}

export function playSpin(args: InternalSpinArgs): SpinResult {
  const isFreeSpin = args.mode === 'freespins';
  const weights = isFreeSpin ? FS_WEIGHTS : BASE_WEIGHTS;

  let grid: Grid;
  let scatterCount: number;
  if (args.forcedInitialGrid) {
    grid = args.forcedInitialGrid.map((col) => [...col]);
    scatterCount = countSymbol(grid, SCATTER);
  } else if (args.mode === 'ante') {
    grid = generateGrid(anteBetWeights(), args.rng);
    scatterCount = countSymbol(grid, SCATTER);
  } else {
    grid = generateGrid(weights, args.rng);
    scatterCount = countSymbol(grid, SCATTER);
  }

  const initialGrid: Grid = grid.map((col) => [...col]);
  const tumbles: TumbleStep[] = [];

  // Track multiplier values keyed by initial grid position. When a multiplier
  // tile lands during a tumble, we record its value here.
  const multValues = new Map<string, number>();

  // Initial multiplier scan (in case FS first grid contains multipliers).
  if (isFreeSpin) {
    for (let c = 0; c < COLS; c++) {
      for (let r = 0; r < ROWS; r++) {
        if (grid[c]![r] === MULTIPLIER) {
          const v = weightedValue(MULTIPLIER_VALUES, args.rng());
          multValues.set(`${c}:${r}`, v);
        }
      }
    }
  }

  let baseWinMultiple = 0;
  let safetyCounter = 0;

  while (true) {
    safetyCounter++;
    if (safetyCounter > 50) break; // pathological guard

    const wins = detectWins(grid);
    if (wins.length === 0) {
      // Even without wins, on the very first eval we still want a record of
      // the initial multiplier positions for the client. We push a "no-op"
      // tumble only when the spin has had at least one prior step.
      break;
    }

    const stepPay = wins.reduce((s, w) => s + w.payMultiple, 0);
    baseWinMultiple += stepPay;

    const removed = wins.flatMap((w) => w.positions);
    // Re-key multipliers: any multiplier in a removed cell would also vanish
    // but multipliers are never IN a winning cluster (different symbol),
    // so their key positions only change because of column collapse.
    const survivingMultBefore = new Map(multValues);

    tumble(grid, removed, weights, args.rng);

    // After the tumble, re-derive multiplier value map. Surviving multipliers
    // have moved down; we need to find them and try to match values from
    // their previous positions in the column they belonged to.
    if (isFreeSpin) {
      const newValues = new Map<string, number>();
      // Heuristic: assign surviving multiplier values by column. Within a
      // column, multipliers preserve relative order; map them to new
      // positions in column order (bottom-up).
      const oldByCol = new Map<number, number[]>();
      for (const key of survivingMultBefore.keys()) {
        const [c, _r] = key.split(':').map(Number);
        const v = survivingMultBefore.get(key)!;
        // Skip multipliers that were inside removed positions (shouldn't
        // happen since multipliers don't form clusters, but defensive).
        const wasRemoved = removed.some((p) => p.col === c && p.row === _r);
        if (wasRemoved) continue;
        let arr = oldByCol.get(c!);
        if (!arr) { arr = []; oldByCol.set(c!, arr); }
        arr.push(v);
      }
      for (let c = 0; c < COLS; c++) {
        // Find multipliers in this column after tumble, bottom-up (highest r first).
        const positionsInCol: number[] = [];
        for (let r = ROWS - 1; r >= 0; r--) {
          if (grid[c]![r] === MULTIPLIER) positionsInCol.push(r);
        }
        const oldVals = oldByCol.get(c) ?? [];
        // New multipliers (just spawned) get fresh values.
        for (let i = 0; i < positionsInCol.length; i++) {
          const r = positionsInCol[i]!;
          if (i < oldVals.length) {
            newValues.set(`${c}:${r}`, oldVals[i]!);
          } else {
            const v = weightedValue(MULTIPLIER_VALUES, args.rng());
            newValues.set(`${c}:${r}`, v);
          }
        }
      }
      multValues.clear();
      for (const [k, v] of newValues) multValues.set(k, v);
    }

    tumbles.push({
      wins,
      removed,
      gridAfter: grid.map((col) => [...col]),
      multipliersAfter: isFreeSpin ? findMultipliers(grid, multValues) : [],
      stepPay,
    });
  }

  const multipliersOnGrid: MultiplierTile[] = isFreeSpin ? findMultipliers(grid, multValues) : [];
  const multiplierSum = multipliersOnGrid.reduce((s, m) => s + m.value, 0);

  let totalWinMultiple = baseWinMultiple;
  // Scatter pay (initial grid only, base/ante mode).
  let scatterMultiple = 0;
  if (args.mode === 'base' || args.mode === 'ante' || args.mode === 'buy') {
    scatterMultiple = scatterPay(scatterCount);
    totalWinMultiple += scatterMultiple;
  }
  // Multiplier sum applies to TUMBLE wins only (the FS bonus mechanic),
  // not to scatter pay. Scatter pay was already added above untouched.
  if (isFreeSpin && multiplierSum > 0 && baseWinMultiple > 0) {
    totalWinMultiple = baseWinMultiple * multiplierSum;
  }
  totalWinMultiple = clampToMaxWin(totalWinMultiple);

  const freeSpinsTriggered = (args.mode === 'base' || args.mode === 'ante' || args.mode === 'buy')
    && scatterCount >= 4;
  const freeSpinsAwarded = freeSpinsTriggered ? FREE_SPINS_AWARDED : 0;

  return {
    initialGrid,
    tumbles,
    scatterCount,
    freeSpinsTriggered,
    freeSpinsAwarded,
    multipliersOnGrid,
    multiplierSum,
    baseWinMultiple,
    totalWinMultiple,
    totalWin: totalWinMultiple * args.bet,
    mode: args.mode,
    bet: args.bet,
  };
}

/* ─── Free spins round ──────────────────────────────────────────── */

export function playFreeSpins(bet: number, rng: () => number): FreeSpinsResult {
  let remaining = FREE_SPINS_AWARDED;
  let played = 0;
  const spins: SpinResult[] = [];
  const retriggers: { atSpinIndex: number; addedSpins: number }[] = [];
  let totalPayMultiple = 0;
  let cappedOut = false;

  while (remaining > 0 && !cappedOut) {
    const result = playSpin({ bet, mode: 'freespins', rng });
    spins.push(result);
    totalPayMultiple += result.totalWinMultiple;
    played++;
    remaining--;

    // Retrigger: 3+ scatters during FS.
    if (result.scatterCount >= FREE_SPINS_RETRIGGER_THRESHOLD) {
      remaining += FREE_SPINS_RETRIGGER;
      retriggers.push({ atSpinIndex: played - 1, addedSpins: FREE_SPINS_RETRIGGER });
    }

    // Global cap. If the total win has already maxed out, end early.
    if (totalPayMultiple >= MAX_WIN_MULTIPLIER) {
      totalPayMultiple = MAX_WIN_MULTIPLIER;
      cappedOut = true;
    }
  }

  return {
    awarded: FREE_SPINS_AWARDED,
    spins,
    retriggers,
    totalPayMultiple,
    totalWin: totalPayMultiple * bet,
  };
}

/* ─── Public spin entry — combines base spin + (optional) free spins ── */

export interface FullSpinResultPublic extends SpinResult {
  freeSpins?: FreeSpinsResult;
}

export function playFullSpin(bet: number, mode: SpinMode, rng: () => number): FullSpinResultPublic {
  if (mode === 'buy') {
    // Buy feature: pay 100× bet, guaranteed FS trigger. The "initial spin"
    // shown to the player is forced to contain 4+ scatters but pays only
    // scatter pay (we set baseWinMultiple from scatter implicitly inside
    // playSpin via SCATTER_PAY).
    const { grid } = buyFeatureGrid(rng);
    const result = playSpin({ bet, mode: 'buy', rng, forcedInitialGrid: grid });
    const fs = playFreeSpins(bet, rng);
    const finalMult = clampToMaxWin(result.totalWinMultiple + fs.totalPayMultiple);
    return {
      ...result,
      totalWinMultiple: finalMult,
      totalWin: finalMult * bet,
      freeSpins: fs,
    };
  }
  if (mode === 'base' || mode === 'ante') {
    const result = playSpin({ bet, mode, rng });
    if (!result.freeSpinsTriggered) return result;
    const fs = playFreeSpins(bet, rng);
    const finalMult = clampToMaxWin(result.totalWinMultiple + fs.totalPayMultiple);
    return {
      ...result,
      totalWinMultiple: finalMult,
      totalWin: finalMult * bet,
      freeSpins: fs,
    };
  }
  // Direct FS spin — not exposed to public API.
  return playSpin({ bet, mode, rng });
}
