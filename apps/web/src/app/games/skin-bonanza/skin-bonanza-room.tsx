'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronDown, ChevronUp, Minus, Plus, Play, Volume2, VolumeX, Info, Zap, Sparkles,
  Loader2, History, X, RotateCw,
} from 'lucide-react';
import {
  COLS, ROWS,
  PAYTABLE, BET_STEPS_CENTS, WIN_TIERS,
  type SpinResult, type FreeSpinsResult, type Grid, type MultiplierTile,
} from '@crazycase/game-skin-bonanza';
import { useWallet } from '@/lib/store';
import { formatUsdCompact } from '@/lib/format';
import { useSkinBonanzaStats } from '@/lib/skin-bonanza-stats';
import {
  preloadAll, playSound, playRandomPop, setMuted, getMuted, startLoop,
} from '@/lib/skin-bonanza-sounds';
import { SkinBonanzaLogo } from './skin-bonanza-logo';
import {
  DURATIONS, EASING, maybeTurbo,
  TIER_THRESHOLDS, TIER_FEATURES, PARTICLE_COUNTS,
} from './animation-tokens';

/* ─── Design tokens ─────────────────────────────────────────────── */

const COL = {
  bg:         '#0a0d12',
  surface:    '#13161c',
  surface2:   '#0f1217',
  border:     'rgba(255,255,255,0.06)',
  borderHi:   'rgba(255,255,255,0.14)',
  textHi:     'rgba(255,255,255,0.96)',
  text:       'rgba(255,255,255,0.78)',
  textLo:     'rgba(255,255,255,0.5)',
  textXLo:    'rgba(255,255,255,0.36)',
  accent:     '#10b981',
  accentDim:  'rgba(16,185,129,0.18)',
  accentSoft: 'rgba(16,185,129,0.08)',
  gold:       '#f59e0b',
  goldDim:    'rgba(245,158,11,0.2)',
} as const;

/** Per-symbol tint for rarity-tinted borders + glows. */
const SYM_TINT: Record<string, string> = {
  karambit:   '#fbbf24', // gold (knife)
  awp:        '#a855f7', // covert purple
  ak47:       '#ec4899', // classified pink
  m4a4:       '#3b82f6', // restricted blue
  deagle:     '#06b6d4', // cyan accent
  usps:       '#84cc16', // lime
  glock:      '#94a3b8', // gray
  p250:       '#64748b', // slate
  fiveseven:  '#475569', // dim slate
  scatter:    '#fbbf24', // gold case
  multiplier: '#10b981', // emerald crate
};

const SYM_LABEL: Record<string, string> = {
  karambit:   'Karambit',
  awp:        'AWP',
  ak47:       'AK-47',
  m4a4:       'M4A4',
  deagle:     'Deagle',
  usps:       'USP-S',
  glock:      'Glock',
  p250:       'P250',
  fiveseven:  'Five-SeveN',
  scatter:    'Gold Case',
  multiplier: 'Crate',
};

/** Symbols v4 — transparent PNG with background removed; no neon, disciplined. */
const SYM_IMG: Record<string, string> = {
  karambit:   '/games/skin-bonanza/symbols-v4/karambit.png',
  awp:        '/games/skin-bonanza/symbols-v4/awp.png',
  ak47:       '/games/skin-bonanza/symbols-v4/ak47.png',
  m4a4:       '/games/skin-bonanza/symbols-v4/m4a4.png',
  deagle:     '/games/skin-bonanza/symbols-v4/deagle.png',
  usps:       '/games/skin-bonanza/symbols-v4/usps.png',
  glock:      '/games/skin-bonanza/symbols-v4/glock.png',
  p250:       '/games/skin-bonanza/symbols-v4/p250.png',
  fiveseven:  '/games/skin-bonanza/symbols-v4/fiveseven.png',
  scatter:    '/games/skin-bonanza/symbols-v4/scatter-case.png',
  multiplier: '/games/skin-bonanza/symbols-v4/multiplier-crate.png',
};

/* ─── Types ─────────────────────────────────────────────────────── */

interface SpinResponse extends SpinResult {
  roundId: string;
  nonce: number;
  costCents: number;
  payoutCents: number;
  freeSpins?: FreeSpinsResult;
  serverSeedHash: string;
  clientSeed: string;
  newServerSeedHash: string;
}

type WinTier = 'none' | 'small' | 'big' | 'huge' | 'mega' | 'super';

/* ─── Helpers ───────────────────────────────────────────────────── */

function winTierFor(multiple: number): WinTier {
  if (multiple <= 0) return 'none';
  if (multiple >= WIN_TIERS.superMega) return 'super';
  if (multiple >= WIN_TIERS.mega) return 'mega';
  if (multiple >= WIN_TIERS.huge) return 'huge';
  if (multiple >= WIN_TIERS.big) return 'big';
  return 'small';
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/* ─── Cell rendering ────────────────────────────────────────────── */

type CellState =
  | { state: 'idle'; symbol: string; key: string }
  | { state: 'winning'; symbol: string; key: string }
  | { state: 'popping'; symbol: string; key: string };

interface DisplayCell {
  symbol: string;
  state: 'idle' | 'winning' | 'popping' | 'empty' | 'mult-activating';
  /** Stable React key — changes when a fresh tile spawns so Framer detects new mount. */
  key: string;
  /** Multiplier value if symbol === 'multiplier'. */
  multValue?: number;
  /** Drop delay ms — for column + row stagger on initial drop / cascade. */
  dropDelay?: number;
}

function GridCell({ cell, turbo, col, row }: { cell: DisplayCell; turbo: boolean; col: number; row: number }) {
  // For mult-activating: relative offset toward the centre-bottom win pill.
  // Each cell flies "home" to the win HUD. Approximate per-cell offset in
  // percentage units relative to its own size; combined Framer translate
  // applies the move uniformly across cells.
  const centerCol = (COLS - 1) / 2;       // 2.5 for 6 cols
  const flyX = (centerCol - col) * 102;   // % — cells converge to the centre column
  const flyY = (ROWS - row) * 100 + 60;   // % — fly down toward below-grid pill
  const tint = SYM_TINT[cell.symbol] ?? COL.borderHi;
  const isMult = cell.symbol === 'multiplier';
  const isScatter = cell.symbol === 'scatter';

  const dropMs    = maybeTurbo(DURATIONS.symbolDrop, turbo);
  const popMs     = maybeTurbo(DURATIONS.symbolPop, turbo);
  const highlightMs = maybeTurbo(DURATIONS.winHighlight, turbo);
  const dropDelayS = (cell.dropDelay ?? 0) / 1000;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -260, scale: 1, scaleY: 1, scaleX: 1 }}
      animate={
        cell.state === 'popping'
          ? {
              opacity: 0,
              scale: 0,
              rotate: 14,
            }
          : cell.state === 'mult-activating'
            ? {
                // Bombs lift slightly, then fly down + inward toward the
                // centre-bottom win pill, shrinking + fading as they "merge"
                // into the accumulating total. Sweet Bonanza pattern.
                opacity: [1, 1, 0],
                scale:   [1, 1.1, 0.25],
                x:       [0, 0, `${flyX}%`],
                y:       [0, -10, `${flyY}%`],
                rotate:  [0, 0, 12],
              }
            : cell.state === 'winning'
              ? {
                  opacity: 1,
                  y: 0,
                  scale: [1, 1.12, 1.05],
                  rotate: 0,
                }
              : {
                  opacity: 1,
                  y: 0,
                  scale: 1,
                  rotate: 0,
                }
      }
      exit={{ opacity: 0, scale: 0, transition: { duration: 0.18 } }}
      transition={
        cell.state === 'popping'
          ? {
              duration: popMs / 1000,
              ease: EASING.popStrong,
            }
          : cell.state === 'mult-activating'
            ? {
                // Slight lift then sweep down with ease-in (gravity feel)
                duration: 0.7,
                ease: 'easeIn',
                times: [0, 0.25, 1],
              }
            : cell.state === 'winning'
              ? {
                  duration: highlightMs / 1000,
                  ease: 'easeInOut',
                  times: [0, 0.45, 1],
                }
              : {
                // initial / cascade drop — tween-based, GPU-friendly, no spring
                y:      { duration: dropMs / 1000, ease: EASING.dropBackOut, delay: dropDelayS },
                opacity:{ duration: 0.16, delay: dropDelayS },
                scale:  { duration: 0.16, delay: dropDelayS },
              }
      }
      className="group relative aspect-square"
      style={{
        // Border + background removed — symbols float on the world. Win + multiplier states
        // produce ambient glow that bleeds into the scene behind them.
        filter:
          cell.state === 'winning'
            ? `drop-shadow(0 0 24px ${COL.accent}aa) drop-shadow(0 0 12px ${COL.accent}88)`
            : isMult
              ? `drop-shadow(0 0 20px ${tint}aa) drop-shadow(0 0 8px ${tint})`
              : isScatter
                ? `drop-shadow(0 0 18px ${tint}aa)`
                : `drop-shadow(0 6px 14px rgba(0,0,0,0.55)) drop-shadow(0 2px 4px rgba(0,0,0,0.4))`,
      }}
    >
      {/* Symbol image — multiplier crates get idle rotation + pulse + breathing glow */}
      {/* Subtle floor shelf — symbols rest on it instead of floating */}
      <div
        className="pointer-events-none absolute bottom-[6%] left-[15%] right-[15%] h-[10%] rounded-[50%]"
        style={{
          background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.25) 50%, transparent 80%)',
          filter: 'blur(2px)',
        }}
      />

      <div
        className="absolute inset-[-6%] flex items-center justify-center will-change-transform"
        style={{ transform: 'translateZ(0)' }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={SYM_IMG[cell.symbol]}
          alt=""
          className="h-full w-full object-contain"
          draggable={false}
          loading="eager"
          decoding="async"
          style={{
            // v4 PNGs are already alpha-cut — no blend mode trickery needed.
            filter: cell.state === 'winning'
              ? `drop-shadow(0 0 14px ${COL.accent}) drop-shadow(0 0 6px ${COL.accent}) brightness(1.08)`
              : `drop-shadow(0 8px 10px rgba(0,0,0,0.5)) drop-shadow(0 2px 3px rgba(0,0,0,0.4))`,
          }}
        />
      </div>

      {/* Multiplier value — always visible while the symbol exists */}
      {isMult && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <span
            className="text-[20px] font-black tabular-nums leading-none sm:text-[24px]"
            style={{
              color: '#ffffff',
              // Strong rounded text outline so it reads on any colored bomb body.
              textShadow:
                '0 0 8px rgba(0,0,0,0.95), 0 2px 4px rgba(0,0,0,0.9), 0 0 2px rgba(0,0,0,1)',
              WebkitTextStroke: '0.6px rgba(0,0,0,0.85)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {cell.multValue ?? 2}×
          </span>
        </div>
      )}

      {/* Win — radial halo glow (rarity-tinted) */}
      {cell.state === 'winning' && (
        <>
          <motion.div
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: [0, 0.85, 0], scale: [0.6, 1.35, 1.55] }}
            transition={{ duration: 0.55, ease: 'easeOut', repeat: Infinity }}
            className="pointer-events-none absolute inset-0 rounded-lg"
            style={{
              background: `radial-gradient(circle at center, ${tint}55 0%, ${tint}00 70%)`,
            }}
          />
          <motion.div
            initial={{ opacity: 0.7, scale: 1 }}
            animate={{ opacity: 0, scale: 1.4 }}
            transition={{ duration: 0.6, ease: 'easeOut', repeat: Infinity }}
            className="pointer-events-none absolute inset-0 rounded-lg"
            style={{ border: `2px solid ${tint}` }}
          />
          <SparkleBurst tint={tint} />
        </>
      )}

      {/* Pop — fragment particles (gravity-falling shards) */}
      {cell.state === 'popping' && <FragmentBurst tint={tint} />}
    </motion.div>
  );
}

/* ─── Particle bursts ───────────────────────────────────────────── */

/** 8 small sparkles radiating outward from cell center while in winning state. */
function SparkleBurst({ tint }: { tint: string }) {
  const N = 8;
  return (
    <div className="pointer-events-none absolute inset-0">
      {Array.from({ length: N }).map((_, i) => {
        const angle = (i / N) * Math.PI * 2;
        const dist = 26 + (i % 2) * 8; // slight variance
        const dx = Math.cos(angle) * dist;
        const dy = Math.sin(angle) * dist;
        const delay = (i % 4) * 0.08;
        return (
          <motion.span
            key={i}
            initial={{ opacity: 0, x: 0, y: 0, scale: 0.4 }}
            animate={{
              opacity: [0, 1, 0],
              x: [0, dx],
              y: [0, dy],
              scale: [0.4, 1, 0.6],
            }}
            transition={{
              duration: 0.55,
              ease: 'easeOut',
              delay,
              repeat: Infinity,
              repeatDelay: 0.4,
            }}
            className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{
              background: tint,
              boxShadow: `0 0 6px ${tint}, 0 0 12px ${tint}88`,
            }}
          />
        );
      })}
    </div>
  );
}

/** 10 fragment shards bursting from cell — used on pop state. */
function FragmentBurst({ tint }: { tint: string }) {
  const N = 10;
  return (
    <div className="pointer-events-none absolute inset-0">
      {Array.from({ length: N }).map((_, i) => {
        const angle = (i / N) * Math.PI * 2 + (i % 2 === 0 ? 0 : Math.PI / N);
        const speed = 60 + (i * 7) % 50;
        const dx = Math.cos(angle) * speed;
        const dy = Math.sin(angle) * speed - 10; // slight upward bias on burst
        const dyFinal = dy + 90; // gravity pulls fragments down by end
        const size = 4 + (i % 3) * 2;
        return (
          <motion.span
            key={i}
            initial={{ opacity: 1, x: 0, y: 0, scale: 1, rotate: 0 }}
            animate={{
              opacity: [1, 1, 0],
              x: [0, dx],
              y: [0, dy, dyFinal],
              scale: [1, 1, 0.4],
              rotate: i * 36,
            }}
            transition={{
              duration: 0.6,
              ease: 'easeOut',
              times: [0, 0.4, 1],
            }}
            className="absolute left-1/2 top-1/2 rounded-sm"
            style={{
              width: size,
              height: size,
              background: tint,
              boxShadow: `0 0 4px ${tint}`,
              translateX: '-50%',
              translateY: '-50%',
            }}
          />
        );
      })}
    </div>
  );
}

/* ─── Grid renderer w/ tumble orchestration ────────────────────── */

interface AnimState {
  cells: DisplayCell[][];   // [col][row]
  totalWin: number;
  multiplierSum: number;
  isFreeSpins: boolean;
  freeSpinsLeft: number;
  freeSpinsTotal: number;
}

const emptyGrid = (): DisplayCell[][] =>
  Array.from({ length: COLS }, (_, c) =>
    Array.from({ length: ROWS }, (_, r) => ({
      symbol: 'p250', state: 'idle' as const, key: `init-${c}-${r}`,
    })),
  );

function gridFromSymbols(
  grid: Grid,
  prefix: string,
  multipliers: MultiplierTile[] = [],
  mode: 'initial' | 'cascade' = 'initial',
): DisplayCell[][] {
  const mults = new Map(multipliers.map((m) => [`${m.col}:${m.row}`, m.value]));
  const colStagger = mode === 'initial'
    ? DURATIONS.columnStagger
    : DURATIONS.cascadeColumnStagger;
  const rowStagger = mode === 'initial'
    ? DURATIONS.rowStagger
    : 0; // cascade: column drops as a block
  return Array.from({ length: COLS }, (_, c) =>
    Array.from({ length: ROWS }, (_, r) => ({
      symbol: grid[c]![r]!,
      state: 'idle' as const,
      key: `${prefix}-${c}-${r}`,
      multValue: mults.get(`${c}:${r}`),
      // Bottom row lands first within a column (Sweet Bonanza pattern):
      // higher r = visually lower = lands first.
      dropDelay: c * colStagger + (ROWS - 1 - r) * rowStagger,
    })),
  );
}

/**
 * Cascade-aware grid rebuilder.
 *
 * Goal: survivors keep their React keys (so Framer Motion `layout` slides
 * them to their new row), only fresh symbols get new keys (so they mount
 * from above and drop in).
 *
 * Inputs:
 *  - prev: the grid BEFORE this tumble step (winners still present but
 *    will be removed). We use it to recover the keys of survivors.
 *  - removed: positions that just popped — these slots are now empty.
 *  - after: the engine's resolved grid AFTER pop + cascade + refill.
 *
 * Per column algorithm:
 *  1. Walk prev[c] top→bottom, skip rows in `removed`. Survivor keys
 *     collected bottom-up.
 *  2. Walk after[c] bottom→top. Bottom slots fill from survivor stack;
 *     top slots are fresh (new key from prefix).
 *  3. Fresh cells get a sequential cascade dropDelay so the column drops
 *     as a tight block from the top.
 */
function cascadeGrid(
  prev: DisplayCell[][],
  removed: { col: number; row: number }[],
  after: Grid,
  prefix: string,
  multipliers: MultiplierTile[],
): DisplayCell[][] {
  const removedByCol = new Map<number, Set<number>>();
  for (const p of removed) {
    let s = removedByCol.get(p.col);
    if (!s) { s = new Set(); removedByCol.set(p.col, s); }
    s.add(p.row);
  }
  const mults = new Map(multipliers.map((m) => [`${m.col}:${m.row}`, m.value]));

  return Array.from({ length: COLS }, (_, c) => {
    const rm = removedByCol.get(c);

    // Collect survivor cells (their original keys), bottom-up (visual order).
    const survivorCells: DisplayCell[] = [];
    for (let r = ROWS - 1; r >= 0; r--) {
      if (rm?.has(r)) continue;
      const sCell = prev[c]?.[r];
      if (sCell !== undefined) survivorCells.push(sCell);
    }

    // Build the new column bottom-up. Bottom slots come from survivors,
    // top slots are fresh (new symbols from `after`).
    const out: DisplayCell[] = new Array(ROWS);
    let freshIdx = 0;
    for (let r = ROWS - 1; r >= 0; r--) {
      const symbol = after[c]![r]!;
      const survivor = survivorCells.shift();
      if (survivor && survivor.symbol === symbol) {
        // Keep survivor's stable key — Framer layout will slide it down.
        out[r] = {
          ...survivor,
          state: 'idle',
          dropDelay: 0,
          // Refresh multiplier value mapping for its new position.
          multValue: mults.get(`${c}:${r}`),
        };
      } else {
        // Fresh symbol falling from the top.
        out[r] = {
          symbol,
          state: 'idle',
          key: `${prefix}-${c}-${r}-${freshIdx++}`,
          multValue: mults.get(`${c}:${r}`),
          // Top-fresh symbols drop as a tight block; tiny extra delay
          // for visual stagger across columns.
          dropDelay: c * DURATIONS.cascadeColumnStagger,
        };
      }
    }
    return out;
  });
}

/* ─── Bet controls ──────────────────────────────────────────────── */

interface BetControlsProps {
  betIdx: number;
  setBetIdx: (n: number) => void;
  mode: 'base' | 'ante' | 'buy';
  setMode: (m: 'base' | 'ante' | 'buy') => void;
  turbo: boolean;
  setTurbo: (b: boolean) => void;
  spinning: boolean;
  balance: bigint;
  onSpin: () => void;
  onBuy: () => void;
}

/**
 * Long-press handler with accelerating auto-repeat.
 * First fire is immediate; subsequent fires speed up from 150ms → 50ms.
 */
function useLongPress(onFire: () => void, enabled: boolean): {
  onMouseDown: () => void;
  onMouseUp: () => void;
  onMouseLeave: () => void;
  onTouchStart: () => void;
  onTouchEnd: () => void;
} {
  const timerRef = useRef<number | null>(null);
  const intervalRef = useRef<number | null>(null);
  const intervalMsRef = useRef<number>(DURATIONS.longPressInterval);

  const stop = useCallback(() => {
    if (timerRef.current !== null) { clearTimeout(timerRef.current); timerRef.current = null; }
    if (intervalRef.current !== null) { clearTimeout(intervalRef.current); intervalRef.current = null; }
    intervalMsRef.current = DURATIONS.longPressInterval;
  }, []);

  const start = useCallback(() => {
    if (!enabled) return;
    onFire();
    timerRef.current = window.setTimeout(() => {
      const tick = () => {
        if (!enabled) { stop(); return; }
        onFire();
        // Accelerate interval down to floor of longPressFinal
        intervalMsRef.current = Math.max(
          DURATIONS.longPressFinal,
          Math.round(intervalMsRef.current * 0.85),
        );
        intervalRef.current = window.setTimeout(tick, intervalMsRef.current);
      };
      intervalRef.current = window.setTimeout(tick, intervalMsRef.current);
    }, DURATIONS.longPressInitial);
  }, [enabled, onFire, stop]);

  useEffect(() => stop, [stop]);

  return {
    onMouseDown: start,
    onMouseUp: stop,
    onMouseLeave: stop,
    onTouchStart: start,
    onTouchEnd: stop,
  };
}

function BetControls(props: BetControlsProps) {
  const { betIdx, setBetIdx, mode, setMode, turbo, setTurbo, spinning, balance, onSpin, onBuy } = props;
  const betCents = BET_STEPS_CENTS[betIdx]!;
  const totalCostCents = mode === 'ante' ? betCents * 1.25 : betCents;
  const buyCostCents = betCents * 100;
  const insufficient = balance < BigInt(Math.round(totalCostCents));
  const insufficientBuy = balance < BigInt(buyCostCents);

  // Click ripple state for spin button
  const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([]);
  const rippleIdRef = useRef(0);

  const decrement = useCallback(() => {
    setBetIdx(Math.max(0, (rippleIdRef.current = 0, betIdx - 1)));
  }, [betIdx, setBetIdx]);
  const increment = useCallback(() => {
    setBetIdx(Math.min(BET_STEPS_CENTS.length - 1, betIdx + 1));
  }, [betIdx, setBetIdx]);

  const decHandlers = useLongPress(decrement, !spinning && betIdx > 0);
  const incHandlers = useLongPress(increment, !spinning && betIdx < BET_STEPS_CENTS.length - 1);

  const fireRipple = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const id = ++rippleIdRef.current;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setRipples((prev) => [...prev, { id, x, y }]);
    setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, DURATIONS.ripple + 100);
  }, []);

  return (
    <div className="grid gap-2.5">
      {/* Bet stepper + ante toggle */}
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <div className="flex items-center gap-1 rounded-xl border p-1.5" style={{
          borderColor: COL.border, background: COL.surface,
        }}>
          <button
            type="button"
            {...decHandlers}
            disabled={spinning || betIdx === 0}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-white/5 active:bg-white/10 disabled:opacity-30 sm:h-9 sm:w-9"
            aria-label="Bahsi azalt"
          >
            <Minus className="h-4 w-4" style={{ color: COL.text }} />
          </button>
          <div className="flex flex-1 flex-col items-center">
            <span className="text-[9px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
              Bahis
            </span>
            <motion.span
              key={betCents}
              initial={{ scale: 1.18, color: COL.accent }}
              animate={{ scale: 1, color: COL.textHi }}
              transition={{ duration: DURATIONS.betFlash / 1000 }}
              className="text-[16px] font-bold tabular-nums"
            >
              {formatUsdCompact(BigInt(betCents))}
            </motion.span>
          </div>
          <button
            type="button"
            {...incHandlers}
            disabled={spinning || betIdx === BET_STEPS_CENTS.length - 1}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-white/5 active:bg-white/10 disabled:opacity-30 sm:h-9 sm:w-9"
            aria-label="Bahsi arttır"
          >
            <Plus className="h-4 w-4" style={{ color: COL.text }} />
          </button>
        </div>

        {/* Ante — iOS-style switch */}
        <button
          type="button"
          onClick={() => setMode(mode === 'ante' ? 'base' : 'ante')}
          disabled={spinning}
          className="flex items-center gap-2 rounded-xl border px-3 py-1.5 transition-colors disabled:opacity-50"
          style={{
            borderColor: mode === 'ante' ? COL.accent : COL.border,
            background: mode === 'ante' ? COL.accentDim : COL.surface,
            color: mode === 'ante' ? COL.accent : COL.text,
          }}
        >
          <div className="text-left">
            <div className="text-[9px] font-semibold uppercase tracking-widest leading-none">Ante</div>
            <div className="text-[10px] font-semibold leading-tight tabular-nums">+25%</div>
          </div>
          {/* Switch track */}
          <span
            className="relative inline-block h-5 w-9 shrink-0 rounded-full transition-colors"
            style={{
              background: mode === 'ante' ? COL.accent : 'rgba(255,255,255,0.1)',
            }}
          >
            <motion.span
              className="absolute top-0.5 h-4 w-4 rounded-full bg-white"
              animate={{ left: mode === 'ante' ? 18 : 2 }}
              transition={{ type: 'spring', stiffness: 500, damping: 30 }}
            />
          </span>
        </button>
      </div>

      {/* Quick bet pills */}
      <div className="grid grid-cols-4 gap-1">
        {[0, 3, 6, 9].map((idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => setBetIdx(idx)}
            disabled={spinning}
            className="rounded-md py-1.5 text-[11px] font-semibold tabular-nums transition-all hover:brightness-125 active:scale-95 disabled:opacity-40"
            style={{
              background: betIdx === idx ? COL.accentDim : 'transparent',
              color: betIdx === idx ? COL.accent : COL.textLo,
              border: `1px solid ${betIdx === idx ? COL.accent : COL.border}`,
            }}
          >
            {formatUsdCompact(BigInt(BET_STEPS_CENTS[idx]!))}
          </button>
        ))}
      </div>

      {/* Main spin button — idle pulse + click ripple */}
      <motion.button
        type="button"
        onClick={(e) => { fireRipple(e); onSpin(); }}
        disabled={spinning || insufficient}
        animate={spinning || insufficient ? { scale: 1 } : { scale: [1, 1.025, 1] }}
        transition={{
          duration: DURATIONS.spinIdlePulse / 1000,
          ease: 'easeInOut',
          repeat: spinning || insufficient ? 0 : Infinity,
        }}
        whileTap={{ scale: 0.96 }}
        className="relative h-16 overflow-hidden rounded-xl text-[15px] font-bold transition-[background,box-shadow,filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 sm:h-14"
        style={{
          background: spinning
            ? COL.surface2
            : `radial-gradient(circle at 50% 30%, #34d962 0%, ${COL.accent} 60%, #0d7e4a 100%)`,
          color: spinning ? COL.text : '#06241b',
          boxShadow: spinning
            ? 'none'
            : `0 0 24px ${COL.accent}66, inset 0 1px 0 rgba(255,255,255,0.25), inset 0 -2px 4px rgba(0,0,0,0.18)`,
        }}
      >
        <span className="relative z-10 inline-flex items-center gap-2">
          {spinning ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              Dönüyor…
            </>
          ) : (
            <>
              <Play className="h-5 w-5" strokeWidth={2.5} />
              ÇEVİR
            </>
          )}
        </span>
        {/* Ripple bursts */}
        {ripples.map((r) => (
          <motion.span
            key={r.id}
            initial={{ opacity: 0.5, scale: 0 }}
            animate={{ opacity: 0, scale: 6 }}
            transition={{ duration: DURATIONS.ripple / 1000, ease: 'easeOut' }}
            className="pointer-events-none absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{
              left: r.x,
              top: r.y,
              background: 'rgba(255,255,255,0.5)',
            }}
          />
        ))}
      </motion.button>

      {/* Buy feature + turbo */}
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <motion.button
          type="button"
          onClick={onBuy}
          disabled={spinning || insufficientBuy}
          whileTap={{ scale: 0.96 }}
          className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border text-[12px] font-semibold transition-colors hover:brightness-125 disabled:cursor-not-allowed disabled:opacity-40"
          style={{
            borderColor: COL.gold,
            background: COL.goldDim,
            color: COL.gold,
          }}
        >
          <Sparkles className="h-3.5 w-3.5" />
          BONUS AL
          <span className="text-[11px] font-normal opacity-70">
            ({formatUsdCompact(BigInt(buyCostCents))})
          </span>
        </motion.button>
        <button
          type="button"
          onClick={() => setTurbo(!turbo)}
          className="inline-flex h-11 w-11 items-center justify-center rounded-xl border transition-all hover:brightness-125 active:scale-95"
          style={{
            borderColor: turbo ? COL.accent : COL.border,
            background: turbo ? COL.accentDim : COL.surface,
            color: turbo ? COL.accent : COL.text,
            boxShadow: turbo ? `0 0 12px ${COL.accent}44` : 'none',
          }}
          title={turbo ? 'Turbo açık' : 'Turbo kapalı'}
        >
          <Zap className="h-4 w-4" strokeWidth={turbo ? 3 : 2} fill={turbo ? COL.accent : 'none'} />
        </button>
      </div>
    </div>
  );
}

/* ─── Paytable modal ────────────────────────────────────────────── */

function PaytableModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.8)' }}
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.92, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="relative w-full max-w-md overflow-hidden rounded-2xl border"
            style={{ background: COL.surface, borderColor: COL.borderHi }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: COL.border }}>
              <h3 className="text-[14px] font-semibold" style={{ color: COL.textHi }}>
                Ödeme Tablosu
              </h3>
              <button onClick={onClose} type="button" className="p-1">
                <X className="h-4 w-4" style={{ color: COL.textLo }} />
              </button>
            </div>

            <div className="max-h-[70vh] overflow-y-auto px-5 py-4">
              <div className="mb-3 text-[11px] leading-relaxed" style={{ color: COL.textLo }}>
                Grid'de 8+ aynı sembol kazandırır — yan yana olmasına gerek yok.
                Kazanan semboller patlar, yeniler düşer.
              </div>

              <div className="space-y-1.5">
                {(Object.entries(PAYTABLE) as [keyof typeof PAYTABLE, [number, number, number]][]).map(([sym, tiers]) => (
                  <div
                    key={sym}
                    className="flex items-center gap-3 rounded-lg border px-2.5 py-2"
                    style={{
                      borderColor: `${SYM_TINT[sym]}40`,
                      background: `linear-gradient(90deg, ${SYM_TINT[sym]}10, transparent)`,
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={SYM_IMG[sym]} alt="" className="h-10 w-10 object-contain" />
                    <div className="flex-1 truncate text-[12px] font-medium" style={{ color: COL.textHi }}>
                      {SYM_LABEL[sym]}
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-right tabular-nums">
                      <div>
                        <div className="text-[9px]" style={{ color: COL.textXLo }}>8–9</div>
                        <div className="text-[11px] font-semibold" style={{ color: COL.text }}>{tiers[0]}×</div>
                      </div>
                      <div>
                        <div className="text-[9px]" style={{ color: COL.textXLo }}>10–11</div>
                        <div className="text-[11px] font-semibold" style={{ color: COL.text }}>{tiers[1]}×</div>
                      </div>
                      <div>
                        <div className="text-[9px]" style={{ color: COL.textXLo }}>12+</div>
                        <div className="text-[11px] font-semibold" style={{ color: COL.accent }}>{tiers[2]}×</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <div className="rounded-lg border p-2.5" style={{ borderColor: `${SYM_TINT.scatter}44`, background: COL.surface2 }}>
                  <div className="flex items-center gap-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={SYM_IMG.scatter} alt="" className="h-10 w-10 object-contain" />
                    <div>
                      <div className="text-[11px] font-semibold" style={{ color: COL.gold }}>Gold Case</div>
                      <div className="text-[9px]" style={{ color: COL.textLo }}>4+ scatter → 10 free spin</div>
                    </div>
                  </div>
                </div>
                <div className="rounded-lg border p-2.5" style={{ borderColor: `${SYM_TINT.multiplier}44`, background: COL.surface2 }}>
                  <div className="flex items-center gap-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={SYM_IMG.multiplier} alt="" className="h-10 w-10 object-contain" />
                    <div>
                      <div className="text-[11px] font-semibold" style={{ color: COL.accent }}>Multiplier</div>
                      <div className="text-[9px]" style={{ color: COL.textLo }}>2× – 100× · Free Spins'te</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 space-y-2 rounded-lg border p-3" style={{ borderColor: COL.border, background: COL.surface2 }}>
                <div className="flex items-center justify-between text-[11px]">
                  <span style={{ color: COL.textLo }}>RTP</span>
                  <span className="font-semibold tabular-nums" style={{ color: COL.text }}>%96.48</span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span style={{ color: COL.textLo }}>Volatilite</span>
                  <span className="font-semibold" style={{ color: COL.text }}>Yüksek (5/5)</span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span style={{ color: COL.textLo }}>Maksimum kazanç</span>
                  <span className="font-semibold tabular-nums" style={{ color: COL.accent }}>21.100× bahis</span>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ─── Multiplier activation — FS spin end ───────────────────────── */

interface MultiplierActivationProps {
  multipliers: MultiplierTile[];
  baseWinCents: number;
  finalWinCents: number;
  onDone: () => void;
}

/**
 * Activation overlay — appears AFTER crates have already exploded in-grid.
 * Shows the total multiplier headline (e.g. "TOPLAM ×40") followed by a
 * counter sayım from baseWin → finalWin (base × multiplier sum).
 */
/**
 * Multiplier activation — Sweet Bonanza pattern.
 *
 * Layout: small "×N" badge drops from above onto the existing win pill at
 * the bottom of the grid. The pill's amount counts up from baseWin to
 * finalWin (= baseWin × sum). The "×N" badge then fades out, leaving only
 * the new accumulated win visible.
 *
 * Sequence:
 *   1. ×N badge falls from y=-30 to y=0 (impacts the win pill area)
 *   2. Brief flash on impact
 *   3. Counter sayım baseWin → finalWin (ease-out)
 *   4. ×N badge fades, overlay dismisses
 */
function MultiplierActivation({ multipliers, baseWinCents, finalWinCents, onDone }: MultiplierActivationProps) {
  const sum = multipliers.reduce((s, m) => s + m.value, 0);
  const [counterValue, setCounterValue] = useState(baseWinCents);
  const [showFlash, setShowFlash] = useState(false);
  const [showBadge, setShowBadge] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const timers: number[] = [];

    // Impact + counter start happen at ~600ms (after badge drop)
    const impactAt = 600;
    timers.push(window.setTimeout(() => {
      if (cancelled) return;
      setShowFlash(true);
      setTimeout(() => { if (!cancelled) setShowFlash(false); }, 220);

      const countDuration = DURATIONS.multTotalCount;
      const t0 = performance.now();
      const tick = () => {
        if (cancelled) return;
        const elapsed = performance.now() - t0;
        const t = Math.min(1, elapsed / countDuration);
        const eased = 1 - Math.pow(1 - t, 3);
        const value = baseWinCents + (finalWinCents - baseWinCents) * eased;
        setCounterValue(Math.round(value));
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, impactAt));

    // Badge fades ~200ms before dismiss
    const fadeBadgeAt = impactAt + DURATIONS.multTotalCount + 600;
    timers.push(window.setTimeout(() => { if (!cancelled) setShowBadge(false); }, fadeBadgeAt));

    // Auto-dismiss after badge fade + read time
    const totalLifetime = fadeBadgeAt + 700;
    timers.push(window.setTimeout(() => { if (!cancelled) onDone(); }, totalLifetime));

    return () => {
      cancelled = true;
      timers.forEach((t) => clearTimeout(t));
    };
  }, [baseWinCents, finalWinCents, onDone]);

  if (multipliers.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-x-0 -bottom-2 z-30 flex flex-col items-center">
      {/* "×N" badge drops onto the pill */}
      <AnimatePresence>
        {showBadge && (
          <motion.div
            initial={{ y: -120, opacity: 0, scale: 0.6, rotate: -8 }}
            animate={{
              y: 0,
              opacity: 1,
              scale: [0.6, 1.18, 1],
              rotate: 0,
            }}
            exit={{ y: -10, opacity: 0, scale: 0.8, transition: { duration: 0.3 } }}
            transition={{
              y: { duration: 0.6, ease: [0.34, 1.56, 0.64, 1] },
              opacity: { duration: 0.3 },
              scale: { duration: 0.6, times: [0, 0.7, 1], ease: 'easeOut' },
              rotate: { duration: 0.5 },
            }}
            className="mb-1 inline-flex items-center justify-center rounded-full border px-4 py-1"
            style={{
              borderColor: 'rgba(212, 164, 74, 0.7)',
              background: 'linear-gradient(180deg, rgba(50, 30, 8, 0.95) 0%, rgba(20, 12, 3, 0.95) 100%)',
              boxShadow: '0 6px 16px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,220,150,0.18)',
            }}
          >
            <span
              className="text-[22px] font-black tabular-nums leading-none sm:text-[26px]"
              style={{
                color: '#ffe8b3',
                textShadow: '0 2px 8px rgba(0,0,0,0.85), 0 0 12px rgba(212, 164, 74, 0.6)',
              }}
            >
              ×{sum}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* The win pill — same look as the live tumble HUD but pulsing on impact */}
      <motion.div
        initial={{ scale: 0.92, opacity: 0, y: 6 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.3 }}
        className="rounded-full border px-5 py-1.5"
        style={{
          borderColor: 'rgba(62, 156, 100, 0.55)',
          background: 'linear-gradient(180deg, rgba(20, 38, 28, 0.92) 0%, rgba(8, 14, 10, 0.92) 100%)',
          boxShadow: showFlash
            ? '0 0 28px rgba(212,164,74,0.6), inset 0 0 16px rgba(212,164,74,0.3), inset 0 1px 0 rgba(170,220,190,0.10)'
            : 'inset 0 1px 0 rgba(170,220,190,0.10), 0 4px 12px rgba(0,0,0,0.5)',
          transition: 'box-shadow 220ms ease-out',
        }}
      >
        <span className="text-[10px] font-bold uppercase tracking-[0.32em]" style={{ color: '#7cc89a' }}>
          Kazanç
        </span>
        <motion.span
          key={Math.floor(counterValue / 100)}
          initial={{ scale: 1.08 }}
          animate={{ scale: 1 }}
          transition={{ duration: 0.18 }}
          className="ml-2 inline-block text-[18px] font-bold tabular-nums"
          style={{ color: '#ffffff' }}
        >
          ${(counterValue / 100).toFixed(2)}
        </motion.span>
      </motion.div>
    </div>
  );
}

/* ─── Win celebration overlay ───────────────────────────────────── */

/**
 * Tier-based win celebration with animated counter, threshold crossover
 * typography swap, and confetti for higher tiers.
 *
 * Behaviour by tier:
 *   - big:       no overlay, smaller typography, fast count
 *   - huge:      35% overlay, brass typography, light confetti
 *   - mega:      62% overlay, large typography, particle storm
 *   - superMega: 78% overlay, max typography, dense confetti
 *
 * Counter uses ease-out cubic — fast start, slow finish — so the final
 * digits feel anticipated. As the counter crosses each tier threshold,
 * the label swaps with a pulse, simulating "Big Win → Huge Win → ..."
 * progression.
 */
/**
 * Win celebration — fresh, reliable implementation.
 *
 * Layout: bordered amber-gold card centred over a dim backdrop. Shows the
 * tier label that escalates as the counter crosses thresholds, then the
 * animated count-up, then a quiet auto-dismiss with optional confetti for
 * the largest wins. Click anywhere to skip to the final value.
 */
function WinCelebration({
  tier,
  amount,
  betCents,
  onDone,
}: {
  tier: WinTier;
  amount: number;
  betCents: number;
  onDone: () => void;
}) {
  const [displayValue, setDisplayValue] = useState(0);
  const [currentTier, setCurrentTier] = useState<WinTier>('small');
  const doneRef = useRef(false);

  // Tier-based feature pick
  const feature =
    tier === 'super' ? TIER_FEATURES.superMega :
    tier === 'mega'  ? TIER_FEATURES.mega :
    tier === 'huge'  ? TIER_FEATURES.huge :
                       TIER_FEATURES.big;

  const totalDuration = feature.countMs;

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone();
  }, [onDone]);

  // Skip non-celebration tiers immediately.
  useEffect(() => {
    if (tier === 'none' || tier === 'small') finish();
  }, [tier, finish]);

  // Counter via rAF + tier crossover detection.
  useEffect(() => {
    if (tier === 'none' || tier === 'small') return;

    let cancelled = false;
    let dismissTimer = 0;
    const t0 = performance.now();

    const tick = () => {
      if (cancelled) return;
      const elapsed = performance.now() - t0;
      const t = Math.min(1, elapsed / totalDuration);
      const eased = 1 - Math.pow(1 - t, 3);
      const v = Math.round(amount * eased);
      setDisplayValue(v);

      const liveMult = v / Math.max(1, betCents);
      let liveTier: WinTier = 'small';
      if (liveMult >= TIER_THRESHOLDS.superMega) liveTier = 'super';
      else if (liveMult >= TIER_THRESHOLDS.mega) liveTier = 'mega';
      else if (liveMult >= TIER_THRESHOLDS.huge) liveTier = 'huge';
      else if (liveMult >= TIER_THRESHOLDS.big) liveTier = 'big';
      setCurrentTier(liveTier);

      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        dismissTimer = window.setTimeout(finish, 1600);
      }
    };
    requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      if (dismissTimer) clearTimeout(dismissTimer);
    };
  }, [tier, amount, betCents, totalDuration, finish]);

  const skip = useCallback(() => {
    setDisplayValue(amount);
    setCurrentTier(tier);
    setTimeout(finish, 220);
  }, [amount, tier, finish]);

  if (tier === 'none' || tier === 'small') return null;

  const label =
    currentTier === 'super' ? 'SÜPER MEGA' :
    currentTier === 'mega'  ? 'MEGA KAZANÇ' :
    currentTier === 'huge'  ? 'MUAZZAM KAZANÇ' :
                              'BÜYÜK KAZANÇ';

  const confettiCount =
    tier === 'super' ? PARTICLE_COUNTS.megaWinConfetti :
    tier === 'mega'  ? PARTICLE_COUNTS.megaWinConfetti :
    tier === 'huge'  ? PARTICLE_COUNTS.bigWinConfetti :
                       0;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={skip}
      className="pointer-events-auto absolute inset-0 z-30 flex cursor-pointer items-center justify-center px-4"
      style={{
        background: `radial-gradient(120% 90% at 50% 50%, rgba(35, 22, 8, ${0.45 + feature.overlayOpacity * 0.45}) 0%, rgba(0,0,0,${0.65 + feature.overlayOpacity * 0.3}) 75%)`,
        backdropFilter: 'blur(4px)',
      }}
    >
      {confettiCount > 0 && <ConfettiBurst count={confettiCount} />}

      <motion.div
        initial={{ scale: 0.85, opacity: 0, y: 18 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.95, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 240, damping: 22 }}
        className="relative flex w-full max-w-[440px] flex-col items-center rounded-3xl border px-8 py-7 sm:max-w-[480px]"
        style={{
          borderColor: 'rgba(212, 164, 74, 0.45)',
          background: 'linear-gradient(180deg, rgba(32, 20, 6, 0.92) 0%, rgba(12, 7, 2, 0.95) 100%)',
          boxShadow: '0 24px 64px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,220,150,0.10)',
        }}
      >
        {/* Tier label — swaps with pulse on crossover */}
        <AnimatePresence mode="wait">
          <motion.div
            key={currentTier}
            initial={{ scale: 0.75, opacity: 0, y: 6 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: -4 }}
            transition={{ type: 'spring', stiffness: 320, damping: 18 }}
            className="text-[12px] font-bold uppercase tracking-[0.42em] sm:text-[14px]"
            style={{
              color: '#e0b864',
              textShadow: '0 2px 8px rgba(0,0,0,0.7)',
            }}
          >
            {label}
          </motion.div>
        </AnimatePresence>

        {/* Animated counter — gradient text fill */}
        <div
          className="mt-3 text-[56px] font-black leading-none tabular-nums sm:text-[80px]"
          style={{
            color: '#ffffff',
            background: 'linear-gradient(180deg, #fff8e6 0%, #ffffff 50%, #f0d088 100%)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            backgroundClip: 'text',
            filter: 'drop-shadow(0 4px 16px rgba(0,0,0,0.7)) drop-shadow(0 0 18px rgba(212,164,74,0.35))',
          }}
        >
          {formatUsdCompact(BigInt(displayValue))}
        </div>

        {/* Bet multiplier caption */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.25 }}
          className="mt-4 inline-flex items-center gap-2 rounded-full border px-4 py-1.5"
          style={{
            borderColor: 'rgba(212, 164, 74, 0.35)',
            background: 'rgba(0,0,0,0.4)',
          }}
        >
          <span
            className="text-[16px] font-bold tabular-nums"
            style={{ color: '#ffffff' }}
          >
            {(displayValue / Math.max(1, betCents)).toFixed(2)}×
          </span>
          <span
            className="text-[10px] font-semibold uppercase tracking-[0.28em]"
            style={{ color: 'rgba(245, 220, 175, 0.75)' }}
          >
            bahis
          </span>
        </motion.div>

        {/* Skip hint */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.55 }}
          transition={{ delay: 0.5 }}
          className="mt-5 text-[10px] uppercase tracking-[0.3em]"
          style={{ color: 'rgba(245, 220, 175, 0.55)' }}
        >
          Atlamak için tıkla
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

/** Falling confetti pieces — random colors, sin-wave drift, gravity. */
function ConfettiBurst({ count }: { count: number }) {
  const palette = ['#10b981', '#fbbf24', '#a855f7', '#ec4899', '#3b82f6', '#06b6d4'];
  const pieces = useMemo(
    () => Array.from({ length: count }).map((_, i) => ({
      id: i,
      x: Math.random() * 100, // % horizontal start
      delay: Math.random() * 0.5,
      duration: 1.8 + Math.random() * 1.4,
      color: palette[i % palette.length]!,
      size: 6 + Math.random() * 6,
      rotateEnd: (Math.random() - 0.5) * 720,
      sway: (Math.random() - 0.5) * 40,
    })),
    [count],
  );

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {pieces.map((p) => (
        <motion.div
          key={p.id}
          initial={{ y: '-10%', x: 0, opacity: 0, rotate: 0 }}
          animate={{
            y: '110%',
            x: p.sway,
            opacity: [0, 1, 1, 0],
            rotate: p.rotateEnd,
          }}
          transition={{
            duration: p.duration,
            delay: p.delay,
            ease: 'easeIn',
            opacity: { times: [0, 0.05, 0.85, 1] },
          }}
          className="absolute rounded-sm"
          style={{
            left: `${p.x}%`,
            width: p.size,
            height: p.size * 0.6,
            background: p.color,
            boxShadow: `0 0 6px ${p.color}aa`,
          }}
        />
      ))}
    </div>
  );
}

/* ─── Free spins entry modal ────────────────────────────────────── */

/**
 * Multi-stage FS entry sequence:
 *   1. White flash overlay (260ms)
 *   2. Particle storm (gold + emerald shards, 100 pieces)
 *   3. Scatter symbol pulsate + center-zoom
 *   4. "FREE SPINS!" zoom-in typography (back-out spring)
 *   5. "10 SPIN KAZANDIN" subtitle fade-in
 *   6. Auto-dismiss after ~3.2s (parent controls timing)
 */
function FreeSpinsEntry({ open }: { open: boolean }) {
  const [showFlash, setShowFlash] = useState(false);
  const [showTitle, setShowTitle] = useState(false);
  const [showSubtitle, setShowSubtitle] = useState(false);

  useEffect(() => {
    if (!open) {
      setShowFlash(false);
      setShowTitle(false);
      setShowSubtitle(false);
      return;
    }
    // Sequence
    setShowFlash(true);
    const t1 = setTimeout(() => setShowFlash(false), DURATIONS.fsFlash);
    const t2 = setTimeout(() => setShowTitle(true), 250);
    const t3 = setTimeout(() => setShowSubtitle(true), 800);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center overflow-hidden"
          style={{
            background: '#0a0604',
            backdropFilter: 'blur(10px)',
          }}
        >
          {/* Fal.ai-generated key art backdrop with subtle zoom-in */}
          <motion.div
            initial={{ scale: 1.08, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.8, ease: 'easeOut' }}
            className="absolute inset-0 bg-cover bg-center"
            style={{
              backgroundImage: "url('/games/skin-bonanza/backgrounds/fs-entry.jpg')",
            }}
          />
          {/* Multi-stop darken vignette so headline reads clearly */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(120% 90% at 50% 65%, rgba(0,0,0,0.15) 0%, rgba(0,0,0,0.55) 55%, rgba(0,0,0,0.88) 100%), linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.15) 40%, rgba(0,0,0,0.20) 100%)',
            }}
          />

          {/* Warm amber flash on entry */}
          <AnimatePresence>
            {showFlash && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 0.5, 0] }}
                exit={{ opacity: 0 }}
                transition={{ duration: DURATIONS.fsFlash / 1000, times: [0, 0.3, 1] }}
                className="pointer-events-none absolute inset-0"
                style={{
                  background: 'radial-gradient(circle at center, rgba(212,164,74,0.70) 0%, transparent 60%)',
                }}
              />
            )}
          </AnimatePresence>

          {/* Particle storm — gold shards */}
          <ParticleStorm count={PARTICLE_COUNTS.fsStorm} />

          {/* Slow rotating volumetric ring behind the case — Sweet Bonanza pattern */}
          <motion.div
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1, rotate: 360 }}
            transition={{
              opacity: { duration: 0.6 },
              scale: { duration: 0.6, ease: [0.34, 1.56, 0.64, 1] },
              rotate: { duration: 24, ease: 'linear', repeat: Infinity },
            }}
            className="pointer-events-none absolute"
            style={{
              width: 'min(720px, 80vw)',
              height: 'min(720px, 80vw)',
              background: 'conic-gradient(from 0deg, transparent 0deg, rgba(212,164,74,0.18) 30deg, transparent 60deg, transparent 180deg, rgba(212,164,74,0.14) 210deg, transparent 240deg, transparent 360deg)',
              borderRadius: '50%',
              mixBlendMode: 'screen',
            }}
          />

          {/* Center stage — case + title vertically stacked, no box around */}
          <div className="relative z-10 flex flex-col items-center px-6 text-center">
            {/* Scatter case — big dramatic zoom-in with bob */}
            <motion.div
              initial={{ scale: 0.2, opacity: 0, y: 40, rotate: -25 }}
              animate={{
                scale: [0.2, 1.25, 1],
                opacity: 1,
                y: 0,
                rotate: 0,
              }}
              transition={{
                duration: 1.0,
                ease: [0.34, 1.56, 0.64, 1],
                times: [0, 0.65, 1],
              }}
              className="relative"
              style={{ width: 'min(220px, 36vw)', height: 'min(220px, 36vw)' }}
            >
              {/* Pulsating glow behind case */}
              <motion.div
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: [0.25, 0.55, 0.25], scale: [0.85, 1.2, 0.85] }}
                transition={{ duration: 2.4, ease: 'easeInOut', repeat: Infinity }}
                className="pointer-events-none absolute inset-[-25%] rounded-full"
                style={{
                  background: 'radial-gradient(circle, rgba(212,164,74,0.55) 0%, rgba(212,164,74,0) 65%)',
                }}
              />
              {/* Slow gentle bob */}
              <motion.div
                animate={{ y: [0, -8, 0] }}
                transition={{ duration: 3, ease: 'easeInOut', repeat: Infinity }}
                className="relative h-full w-full"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={SYM_IMG.scatter}
                  alt=""
                  className="h-full w-full object-contain"
                  style={{
                    filter: 'drop-shadow(0 16px 32px rgba(0,0,0,0.7)) drop-shadow(0 0 36px rgba(212, 164, 74, 0.55))',
                  }}
                />
              </motion.div>
            </motion.div>

            {/* Eyebrow */}
            <AnimatePresence>
              {showTitle && (
                <motion.div
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4 }}
                  className="mt-8 text-[12px] font-bold uppercase tracking-[0.5em] sm:text-[13px]"
                  style={{
                    color: '#e0b864',
                    textShadow: '0 2px 8px rgba(0,0,0,0.7)',
                  }}
                >
                  Bonus Açıldı
                </motion.div>
              )}
            </AnimatePresence>

            {/* Main title — dramatic large */}
            <AnimatePresence>
              {showTitle && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.5, y: 24 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{
                    type: 'spring',
                    stiffness: 220,
                    damping: 14,
                    delay: 0.1,
                  }}
                  className="relative mt-3 text-[72px] font-black uppercase leading-[0.95] tracking-[0.02em] sm:text-[112px]"
                  style={{
                    color: '#ffffff',
                    background: 'linear-gradient(180deg, #fff8e6 0%, #ffffff 50%, #f0d088 100%)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    backgroundClip: 'text',
                    filter: 'drop-shadow(0 6px 20px rgba(0,0,0,0.7)) drop-shadow(0 0 24px rgba(212,164,74,0.35))',
                  }}
                >
                  Free Spins
                </motion.div>
              )}
            </AnimatePresence>

            {/* Subtitle — number + label */}
            <AnimatePresence>
              {showSubtitle && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4 }}
                  className="mt-4 flex items-baseline gap-3"
                >
                  <motion.span
                    initial={{ scale: 0.5, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.05 }}
                    className="text-[38px] font-black leading-none tabular-nums sm:text-[48px]"
                    style={{
                      color: '#ffffff',
                      textShadow: '0 4px 14px rgba(0,0,0,0.7), 0 0 18px rgba(212,164,74,0.45)',
                    }}
                  >
                    10
                  </motion.span>
                  <span
                    className="text-[13px] font-bold uppercase tracking-[0.32em] sm:text-[15px]"
                    style={{
                      color: 'rgba(245, 220, 175, 0.85)',
                      textShadow: '0 2px 6px rgba(0,0,0,0.7)',
                    }}
                  >
                    Bedava Dönüş
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Auto-continue hint */}
            <AnimatePresence>
              {showSubtitle && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 0.6 }}
                  transition={{ duration: 0.4, delay: 0.6 }}
                  className="mt-8 text-[10px] uppercase tracking-[0.32em]"
                  style={{ color: 'rgba(245, 220, 175, 0.55)' }}
                >
                  Hazırlanıyor…
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Ambient idle particles — slow upward drift with sin-wave horizontal sway.
 * Lives behind the game board, fills empty space, sustains "alive" feel.
 */
function AmbientParticles({ count }: { count: number }) {
  const pieces = useMemo(
    () => Array.from({ length: count }).map((_, i) => ({
      id: i,
      x: Math.random() * 100,
      delay: Math.random() * (DURATIONS.ambientParticleDrift / 1000),
      duration: (DURATIONS.ambientParticleDrift / 1000) * (0.85 + Math.random() * 0.3),
      size: 2 + Math.random() * 3,
      swayPx: (Math.random() - 0.5) * 30,
      opacity: 0.25 + Math.random() * 0.45,
    })),
    [count],
  );

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {pieces.map((p) => (
        <motion.div
          key={p.id}
          initial={{ y: '110%', x: 0, opacity: 0 }}
          animate={{
            y: '-15%',
            x: [0, p.swayPx, -p.swayPx, 0],
            opacity: [0, p.opacity, p.opacity, 0],
          }}
          transition={{
            duration: p.duration,
            delay: p.delay,
            ease: 'linear',
            repeat: Infinity,
            opacity: { times: [0, 0.1, 0.9, 1] },
            x: { duration: p.duration, ease: 'easeInOut', repeat: Infinity },
          }}
          className="absolute rounded-full"
          style={{
            left: `${p.x}%`,
            width: p.size,
            height: p.size,
            background: '#10b981',
            boxShadow: `0 0 ${p.size * 2}px #10b98199`,
          }}
        />
      ))}
    </div>
  );
}

/** Radial particle burst from center — used in FS entry. */
function ParticleStorm({ count }: { count: number }) {
  const palette = [COL.gold, COL.accent, '#fbbf24', '#fcd34d', '#ffffff'];
  const pieces = useMemo(
    () => Array.from({ length: count }).map((_, i) => {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const distance = 200 + Math.random() * 400;
      return {
        id: i,
        dx: Math.cos(angle) * distance,
        dy: Math.sin(angle) * distance,
        delay: Math.random() * 0.3,
        duration: 1.5 + Math.random() * 1.0,
        color: palette[i % palette.length]!,
        size: 4 + Math.random() * 6,
        rotate: (Math.random() - 0.5) * 720,
      };
    }),
    [count],
  );

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {pieces.map((p) => (
        <motion.div
          key={p.id}
          initial={{ x: 0, y: 0, opacity: 0, scale: 0, rotate: 0 }}
          animate={{
            x: p.dx,
            y: p.dy + 200, // gravity bias
            opacity: [0, 1, 1, 0],
            scale: [0, 1, 1, 0.5],
            rotate: p.rotate,
          }}
          transition={{
            duration: p.duration,
            delay: p.delay,
            ease: 'easeOut',
            opacity: { times: [0, 0.15, 0.75, 1] },
            scale: { times: [0, 0.15, 0.75, 1] },
          }}
          className="absolute left-1/2 top-1/2 rounded-sm"
          style={{
            width: p.size,
            height: p.size * 0.6,
            background: p.color,
            boxShadow: `0 0 8px ${p.color}aa`,
          }}
        />
      ))}
    </div>
  );
}

/* ─── Free spins retrigger overlay ──────────────────────────────── */

function RetriggerOverlay({ open, addedSpins }: { open: boolean; addedSpins: number }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="pointer-events-none absolute inset-0 z-35 flex items-center justify-center"
        >
          <motion.div
            initial={{ scale: 0.4, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.7, opacity: 0, y: -20 }}
            transition={{ type: 'spring', stiffness: 280, damping: 16 }}
            className="text-center"
          >
            <div
              className="text-[12px] font-bold uppercase tracking-[0.32em]"
              style={{ color: COL.gold, textShadow: `0 0 18px ${COL.gold}` }}
            >
              Yeniden Tetiklendi
            </div>
            <div
              className="mt-1 text-[52px] font-black leading-none"
              style={{
                color: '#fff',
                textShadow: `0 0 28px ${COL.gold}, 0 0 8px ${COL.gold}, 0 4px 12px rgba(0,0,0,0.6)`,
              }}
            >
              +{addedSpins}
            </div>
            <div
              className="mt-1 text-[14px] font-bold tracking-widest"
              style={{ color: COL.gold }}
            >
              FREE SPIN
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ─── Main room component ───────────────────────────────────────── */

export function SkinBonanzaRoom() {
  // Wallet
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);

  // Session
  const [sessionId, setSessionId] = useState<string | null>(null);

  // Bet state
  const [betIdx, setBetIdx] = useState(3); // default $1.00
  const [mode, setMode] = useState<'base' | 'ante' | 'buy'>('base');
  const [turbo, setTurbo] = useState(false);
  const [muteUi, setMuteUi] = useState(false);

  // Animation state
  const [cells, setCells] = useState<DisplayCell[][]>(emptyGrid);
  const [spinning, setSpinning] = useState(false);
  const [lastWin, setLastWin] = useState<number>(0);
  /** Cents accrued across tumble steps in the current spin (live HUD). */
  const [tumbleAccumulated, setTumbleAccumulated] = useState<number>(0);
  const [winTier, setWinTier] = useState<WinTier>('none');
  const [showCelebration, setShowCelebration] = useState(false);
  const [paytableOpen, setPaytableOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [autoplayOpen, setAutoplayOpen] = useState(false);
  const [autoSpins, setAutoSpins] = useState(0);
  const autoSpinsRef = useRef(0);
  useEffect(() => { autoSpinsRef.current = autoSpins; }, [autoSpins]);

  // FS state
  const [showFsEntry, setShowFsEntry] = useState(false);
  const [fsActive, setFsActive] = useState(false);
  const [fsLeft, setFsLeft] = useState(0);
  const [fsTotal, setFsTotal] = useState(0);
  const [fsAccumulated, setFsAccumulated] = useState(0);

  // Multiplier activation (FS spin end sequence)
  const [activation, setActivation] = useState<{
    multipliers: MultiplierTile[];
    baseWinCents: number;
    finalWinCents: number;
  } | null>(null);
  const activationResolver = useRef<(() => void) | null>(null);

  // FS retrigger overlay (+5 spins notification)
  const [retriggerInfo, setRetriggerInfo] = useState<{ addedSpins: number } | null>(null);

  // Pre-FS-entry trigger shake — grid jitter when 4+ scatters land
  const [triggerShake, setTriggerShake] = useState(false);

  // Stats
  const addRound = useSkinBonanzaStats((s) => s.addRound);
  const recentRounds = useSkinBonanzaStats((s) => s.rounds);

  const balance = useMemo(() => BigInt(balanceCC), [balanceCC]);

  // Init wallet + session + preload assets
  useEffect(() => {
    initialiseIfNeeded();
    preloadAll();
    void fetch('/api/games/skin-bonanza/session/init', { method: 'POST' })
      .then((r) => r.json())
      .then((data: { sessionId: string }) => setSessionId(data.sessionId))
      .catch(() => undefined);
  }, [initialiseIfNeeded]);

  /* ─── Animation pipeline ────────────────────────────────────── */

  const playTumbles = useCallback(
    async (
      initialGrid: Grid,
      tumbles: SpinResult['tumbles'],
      idPrefix: string,
      isFs: boolean,
      onStepWin?: (stepPayCents: number) => void,
    ) => {
      // Drop initial grid — sequential per column with row stagger.
      const start = gridFromSymbols(initialGrid, `${idPrefix}-i`, [], 'initial');
      setCells(start);
      playSound('spinStart', 0.5);

      // Wait for the full stagger ladder + a single symbol drop time.
      const initialDropTotal =
        DURATIONS.symbolDrop +
        (COLS - 1) * DURATIONS.columnStagger +
        (ROWS - 1) * DURATIONS.rowStagger +
        DURATIONS.landingSquash;
      await delay(maybeTurbo(initialDropTotal, turbo));
      playSound('reelLand', 0.5);

      // Walk each tumble step
      const betCents = BET_STEPS_CENTS[betIdx]!;
      for (let i = 0; i < tumbles.length; i++) {
        const step = tumbles[i]!;
        // Mark winners → highlight pulse
        const winningKeys = new Set<string>();
        for (const w of step.wins) {
          for (const p of w.positions) winningKeys.add(`${p.col}:${p.row}`);
        }
        setCells((prev) => prev.map((col, c) =>
          col.map((cell, r) => ({
            ...cell,
            state: winningKeys.has(`${c}:${r}`) ? 'winning' as const : cell.state,
          })),
        ));
        await delay(maybeTurbo(DURATIONS.winHighlight, turbo));
        await delay(maybeTurbo(DURATIONS.winToPopDelay, turbo));

        // Sequential pop — left-to-right, top-to-bottom, 35ms stagger.
        // Each pop fires its own sound for the "tatatatak" feel.
        const orderedPositions = Array.from(winningKeys).sort((a, b) => {
          const [ac, ar] = a.split(':').map(Number);
          const [bc, br] = b.split(':').map(Number);
          if (ac !== bc) return ac! - bc!;
          return ar! - br!;
        });
        const popStagger = maybeTurbo(DURATIONS.popStagger, turbo);
        const popped = new Set<string>();
        for (let p = 0; p < orderedPositions.length; p++) {
          popped.add(orderedPositions[p]!);
          setCells((prev) => prev.map((col, c) =>
            col.map((cell, r) => {
              const key = `${c}:${r}`;
              if (popped.has(key)) return { ...cell, state: 'popping' as const };
              return cell;
            }),
          ));
          playRandomPop();
          if (p < orderedPositions.length - 1) await delay(popStagger);
        }
        await delay(maybeTurbo(DURATIONS.symbolPop, turbo));
        playSound('cascade', 0.4);

        // Report this step's win to the caller for live HUD accumulation.
        // step.stepPay is in × bet units; convert to cents.
        if (onStepWin) {
          const stepPayCents = Math.round(step.stepPay * betCents);
          if (stepPayCents > 0) onStepWin(stepPayCents);
        }

        // Cascade — survivors keep stable keys (slide down via Framer layout),
        // only freshly spawned symbols mount from above and drop in.
        setCells((prev) => cascadeGrid(
          prev,
          step.removed,
          step.gridAfter,
          `${idPrefix}-t${i}`,
          isFs ? step.multipliersAfter : [],
        ));
        const cascadeTotal =
          DURATIONS.cascadeDrop +
          (COLS - 1) * DURATIONS.cascadeColumnStagger +
          DURATIONS.landingSquash;
        await delay(maybeTurbo(cascadeTotal, turbo));
      }
    },
    [turbo, betIdx],
  );

  /* ─── Spin entry points ─────────────────────────────────────── */

  const doSpin = useCallback(async (spinMode: 'base' | 'ante' | 'buy') => {
    if (!sessionId || spinning) return;
    const betCents = BET_STEPS_CENTS[betIdx]!;
    const costCents = spinMode === 'ante' ? Math.round(betCents * 1.25) : spinMode === 'buy' ? betCents * 100 : betCents;

    // Read balance fresh from the store to avoid stale closure values.
    const liveBalance = BigInt(useWallet.getState().balanceCC);
    if (liveBalance < BigInt(costCents)) return;

    // Debit
    if (!debit(BigInt(costCents))) return;

    setSpinning(true);
    setLastWin(0);
    setTumbleAccumulated(0);
    setWinTier('none');
    setShowCelebration(false);

    try {
      const res = await fetch('/api/games/skin-bonanza/spin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, betCents, mode: spinMode }),
      });
      if (!res.ok) {
        // Refund on error
        credit(BigInt(costCents));
        return;
      }
      const data = (await res.json()) as SpinResponse;

      // Play the base spin animation — accumulate each tumble's pay live.
      let baseTumbleAccum = 0;
      await playTumbles(
        data.initialGrid,
        data.tumbles,
        `s${data.nonce}`,
        false,
        (stepPayCents) => {
          baseTumbleAccum += stepPayCents;
          setTumbleAccumulated(baseTumbleAccum);
        },
      );

      // We DEFER all `credit()` calls to the very end so the wallet UI does
      // not jiggle mid-spin. Track running win in local variable instead.
      const baseWinCents = Math.round(data.baseWinMultiple * betCents);
      let runningWin = baseWinCents;
      if (baseWinCents > 0) {
        setLastWin(baseWinCents);
        const tier = winTierFor(data.baseWinMultiple);
        if (tier !== 'none' && tier !== 'small') {
          setWinTier(tier);
          setShowCelebration(true);
        }
      }

      // FS rollout
      if (data.freeSpins) {
        // Pre-trigger shake: 4+ scatters just landed → freeze + jitter
        setTriggerShake(true);
        playSound('fsTrigger', 0.7);
        await delay(maybeTurbo(DURATIONS.fsTumbleFreeze + DURATIONS.fsScreenShake, turbo));
        setTriggerShake(false);

        // Open the entry modal sequence
        setShowFsEntry(true);
        await delay(maybeTurbo(DURATIONS.fsAutoContinue, turbo));
        setShowFsEntry(false);

        setFsActive(true);
        setFsTotal(data.freeSpins.spins.length);
        setFsLeft(data.freeSpins.spins.length);
        setFsAccumulated(0);

        const stopAmbient = startLoop('fsAmbient', 0.25);

        for (let i = 0; i < data.freeSpins.spins.length; i++) {
          const fsSpin = data.freeSpins.spins[i]!;
          // Reset tumble accumulator for this FS spin
          let fsSpinAccum = 0;
          setTumbleAccumulated(0);
          await playTumbles(
            fsSpin.initialGrid,
            fsSpin.tumbles,
            `fs${data.nonce}-${i}`,
            true,
            (stepPayCents) => {
              fsSpinAccum += stepPayCents;
              setTumbleAccumulated(fsSpinAccum);
            },
          );

          // If this spin had multiplier crates on the grid and any base win,
          // run the activation sequence: sequential reveal → "TOTAL ×N" → count up.
          const hasMultipliers = fsSpin.multipliersOnGrid.length > 0;
          const hasBaseWin = fsSpin.baseWinMultiple > 0;
          const baseCents = Math.round(fsSpin.baseWinMultiple * betCents);
          const finalCents = Math.round(fsSpin.totalWinMultiple * betCents);

          if (hasMultipliers && hasBaseWin && finalCents > baseCents) {
            playSound('multiplierActive', 0.7);

            // Stage 1 — Crates explode in their grid positions (Sweet Bonanza
            // pattern). Set mult-activating state on each crate cell. Cells
            // animate scale 0 + fade in ~600ms.
            const mults = fsSpin.multipliersOnGrid;
            setCells((prev) => prev.map((col, c) =>
              col.map((cell, r) => {
                const isMult = mults.some((m) => m.col === c && m.row === r);
                if (isMult) return { ...cell, state: 'mult-activating' as const };
                return cell;
              }),
            ));
            await delay(maybeTurbo(700, turbo));

            // Stage 2 — Show "TOTAL ×N" counter overlay + count up base → final
            await new Promise<void>((resolve) => {
              setActivation({
                multipliers: fsSpin.multipliersOnGrid,
                baseWinCents: baseCents,
                finalWinCents: finalCents,
              });
              const cleanup = () => {
                setActivation(null);
                resolve();
              };
              activationResolver.current = cleanup;
            });
          }

          // Accumulate FS spin win locally (do NOT credit yet).
          if (finalCents > 0) {
            runningWin += finalCents;
            setLastWin(runningWin);
            setFsAccumulated((s) => s + finalCents);
          }
          setFsLeft((s) => s - 1);

          // Retrigger overlay if this spin produced 3+ scatters
          const retrigger = data.freeSpins.retriggers.find((r) => r.atSpinIndex === i);
          if (retrigger) {
            playSound('fsTrigger', 0.6);
            setRetriggerInfo({ addedSpins: retrigger.addedSpins });
            setFsTotal((s) => s + retrigger.addedSpins);
            setFsLeft((s) => s + retrigger.addedSpins);
            await delay(maybeTurbo(DURATIONS.fsRetrigger, turbo));
            setRetriggerInfo(null);
          }

          await delay(maybeTurbo(700, turbo));
        }
        stopAmbient();
        setFsActive(false);

        // Final FS tier
        const totalMult = data.freeSpins.totalPayMultiple + data.baseWinMultiple;
        const tier = winTierFor(totalMult);
        if (tier !== 'none' && tier !== 'small') {
          setWinTier(tier);
          setShowCelebration(true);
          // Win sound
          if (tier === 'mega' || tier === 'super') playSound('winMega', 0.8);
          else if (tier === 'huge') playSound('winBig', 0.7);
          else playSound('winMedium', 0.6);
        }
      } else if (data.baseWinMultiple >= WIN_TIERS.big) {
        // Sound for big base win
        const tier = winTierFor(data.baseWinMultiple);
        if (tier === 'mega' || tier === 'super') playSound('winMega', 0.7);
        else if (tier === 'huge') playSound('winBig', 0.6);
        else playSound('winMedium', 0.5);
      } else if (data.baseWinMultiple > 0) {
        playSound('winSmall', 0.4);
      }

      // Single deferred credit at the very end of the entire spin sequence
      // (base + FS rollout + activation). Prevents wallet UI jitter.
      if (runningWin > 0) {
        credit(BigInt(runningWin));
      }

      // Stats
      addRound({
        roundId: data.roundId,
        nonce: data.nonce,
        mode: spinMode,
        betCents,
        costCents,
        payoutCents: runningWin,
        totalWinMultiple: data.totalWinMultiple + (data.freeSpins?.totalPayMultiple ?? 0),
        freeSpinsTriggered: data.freeSpinsTriggered,
        endedAt: Date.now(),
      });
    } finally {
      setSpinning(false);
    }
  }, [sessionId, spinning, betIdx, debit, credit, playTumbles, addRound, turbo]);

  const onSpinClick = () => doSpin(mode === 'ante' ? 'ante' : 'base');
  const onBuyClick = () => doSpin('buy');

  // Autoplay loop — after each completed spin, decrement counter and re-fire.
  // Stops on bonus trigger (safety) or when user resets to 0.
  useEffect(() => {
    if (autoSpins <= 0 || spinning) return;
    const id = window.setTimeout(() => {
      setAutoSpins((s) => Math.max(0, s - 1));
      doSpin(mode === 'ante' ? 'ante' : 'base');
    }, 350);
    return () => clearTimeout(id);
  }, [autoSpins, spinning, mode, doSpin]);

  // Toggle mute
  useEffect(() => { setMuted(muteUi); }, [muteUi]);

  const currentBetCents = BET_STEPS_CENTS[betIdx]!;
  const totalCostCents = mode === 'ante' ? Math.round(currentBetCents * 1.25) : currentBetCents;
  const buyCostCents = currentBetCents * 100;
  const insufficient = balance < BigInt(totalCostCents);
  const insufficientBuy = balance < BigInt(buyCostCents);

  // Scroll lock — slot must occupy viewport, no page scroll.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  return (
    <div
      className="mx-auto flex w-full max-w-[1180px] flex-col px-2 pb-2 pt-2 sm:px-3 sm:pt-3"
      style={{
        color: COL.text,
        height: 'calc(100vh - 64px)', // leave room for top app chrome
        maxHeight: 'calc(100vh - 64px)',
      }}
    >
      {/* Full-bleed scene container — background image + ambient + grid + overlays + dock */}
      <div
        className="relative flex flex-1 flex-col overflow-hidden rounded-3xl"
        style={{
          background: '#0a0d12',
          boxShadow: '0 24px 64px rgba(0,0,0,0.6), inset 0 0 0 1px rgba(255,255,255,0.04)',
        }}
      >
        {/* Background scene — Mirage rooftop sunset (warm + bright) */}
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{
            backgroundImage: "url('/games/skin-bonanza/backgrounds/mirage-sunset.jpg')",
            filter: fsActive ? 'saturate(1.2) brightness(1.0)' : 'saturate(1.05) brightness(0.85)',
            transition: 'filter 600ms ease-out',
          }}
        />
        {/* Soft warm vignette — keep scene alive but readable */}
        <div
          className="absolute inset-0"
          style={{
            background: fsActive
              ? `radial-gradient(115% 80% at 50% 45%, rgba(20,12,4,0.25) 0%, rgba(15,8,2,0.50) 60%, rgba(8,4,0,0.78) 100%)`
              : `radial-gradient(115% 80% at 50% 40%, rgba(20,12,4,0.30) 0%, rgba(15,8,2,0.55) 65%, rgba(8,4,0,0.82) 100%)`,
          }}
        />

        {/* Volumetric light rays — slow rotating, very subtle */}
        <motion.div
          className="pointer-events-none absolute inset-0"
          animate={{ rotate: [0, 360] }}
          transition={{ duration: 320, ease: 'linear', repeat: Infinity }}
          style={{
            background: `conic-gradient(from 0deg at 50% 30%, transparent 0deg, ${COL.accent}08 25deg, transparent 50deg, transparent 180deg, ${COL.gold}06 205deg, transparent 230deg, transparent 360deg)`,
            mixBlendMode: 'screen',
          }}
        />

        {/* Ambient particles — over background, behind UI */}
        <AmbientParticles count={PARTICLE_COUNTS.ambientIdle} />

        {/* ─── Top minimal HUD ────────────────────────────────────── */}
        <div className="relative z-20 flex items-center justify-between px-5 pt-4 sm:px-7">
          <SkinBonanzaLogo height={30} />
          <div className="flex items-center gap-1.5">
            <IconChip onClick={() => setMuteUi(!muteUi)} ariaLabel={muteUi ? 'Sesi aç' : 'Sesi kapat'}>
              {muteUi ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </IconChip>
            <IconChip onClick={() => setHistoryOpen(true)} ariaLabel="Geçmiş">
              <History className="h-3.5 w-3.5" />
            </IconChip>
            <IconChip onClick={() => setPaytableOpen(true)} ariaLabel="Ödeme tablosu">
              <Info className="h-3.5 w-3.5" />
            </IconChip>
          </div>
        </div>

        {/* ─── Game board — grid floats in scene ──────────────────── */}
        <div className="relative z-10 flex flex-col items-center px-4 pt-3 sm:pt-5">
          {/* FS counter — mat dual-section badge above grid */}
          {fsActive && (
            <motion.div
              initial={{ y: -12, opacity: 0, scale: 0.94 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              transition={{ type: 'spring', stiffness: 280, damping: 22 }}
              className="mb-3 flex overflow-hidden rounded-2xl border"
              style={{
                borderColor: 'rgba(198, 150, 70, 0.45)',
                background: 'linear-gradient(180deg, rgba(35, 22, 8, 0.92) 0%, rgba(15, 9, 3, 0.92) 100%)',
                boxShadow: '0 6px 20px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,220,150,0.10)',
              }}
            >
              {/* Left section — Free Spin counter */}
              <div className="flex items-center gap-2.5 px-4 py-1.5">
                <div className="flex flex-col leading-none">
                  <span
                    className="text-[9px] font-bold uppercase tracking-[0.28em]"
                    style={{ color: '#c69646' }}
                  >
                    Free Spin
                  </span>
                  <div className="mt-1 flex items-baseline gap-1">
                    <motion.span
                      key={fsLeft}
                      initial={{ scale: 1.25, color: '#f0d088' }}
                      animate={{ scale: 1, color: '#ffffff' }}
                      transition={{ duration: 0.3 }}
                      className="text-[20px] font-bold tabular-nums"
                    >
                      {fsLeft}
                    </motion.span>
                    <span
                      className="text-[12px] font-semibold tabular-nums"
                      style={{ color: 'rgba(255,255,255,0.4)' }}
                    >
                      / {fsTotal}
                    </span>
                  </div>
                </div>
              </div>

              {/* Divider */}
              {fsAccumulated > 0 && (
                <div className="my-1.5 w-px" style={{ background: 'rgba(255,255,255,0.08)' }} />
              )}

              {/* Right section — accumulated bonus (cool blue theme) */}
              {fsAccumulated > 0 && (
                <motion.div
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="flex items-center gap-2.5 px-4 py-1.5"
                  style={{ background: 'rgba(56, 110, 178, 0.14)' }}
                >
                  <div className="flex flex-col leading-none">
                    <span
                      className="text-[9px] font-bold uppercase tracking-[0.28em]"
                      style={{ color: '#7eb4e8' }}
                    >
                      Bonus Toplam
                    </span>
                    <motion.span
                      key={fsAccumulated}
                      initial={{ scale: 1.18, color: '#cfe4fb' }}
                      animate={{ scale: 1, color: '#a8d0f5' }}
                      transition={{ duration: 0.3 }}
                      className="mt-1 text-[18px] font-bold tabular-nums"
                      style={{
                        textShadow: '0 2px 8px rgba(0,0,0,0.6), 0 0 12px rgba(89, 143, 209, 0.40)',
                      }}
                    >
                      {formatUsdCompact(BigInt(fsAccumulated))}
                    </motion.span>
                  </div>
                </motion.div>
              )}
            </motion.div>
          )}

          {/* Grid — borderless, floating, viewport-fit (height-driven).
              Reserve extra space for FS counter pill (top) + dock (bottom).
              Base reservation 300px; +80px when FS active so dock never clips. */}
          <div
            className="relative mx-auto flex w-full items-center justify-center"
            style={{
              maxWidth: fsActive
                ? 'min(640px, calc((100vh - 360px) * 6 / 5))'
                : 'min(700px, calc((100vh - 300px) * 6 / 5))',
            }}
          >
            <motion.div
              className="grid w-full gap-1.5"
              animate={triggerShake ? { x: [0, -5, 5, -4, 4, -3, 3, 0] } : { x: 0 }}
              transition={triggerShake ? { duration: DURATIONS.fsScreenShake / 1000 } : { duration: 0 }}
              style={{
                gridTemplateColumns: `repeat(${COLS}, 1fr)`,
                gridTemplateRows: `repeat(${ROWS}, 1fr)`,
                aspectRatio: `${COLS} / ${ROWS}`,
              }}
            >
              {Array.from({ length: ROWS }, (_, r) =>
                Array.from({ length: COLS }, (_, c) => {
                  const cell = cells[c]?.[r];
                  if (!cell) return <div key={`empty-${c}-${r}`} />;
                  return <GridCell key={cell.key} cell={cell} turbo={turbo} col={c} row={r} />;
                }),
              )}
            </motion.div>

            {/* Live tumble accumulator — visible while spin is mid-flight.
                Each tumble pop adds its step pay; HUD shows running total. */}
            <AnimatePresence>
              {tumbleAccumulated > 0 && spinning && !showCelebration && !activation && (
                <motion.div
                  initial={{ y: 8, opacity: 0, scale: 0.94 }}
                  animate={{ y: 0, opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, y: -8, transition: { duration: 0.25 } }}
                  className="pointer-events-none absolute inset-x-0 -bottom-2 z-20 flex items-center justify-center"
                >
                  <div
                    className="rounded-full border px-5 py-1.5"
                    style={{
                      borderColor: 'rgba(62, 156, 100, 0.55)',
                      background: 'linear-gradient(180deg, rgba(20, 38, 28, 0.92) 0%, rgba(8, 14, 10, 0.92) 100%)',
                      boxShadow: 'inset 0 1px 0 rgba(170,220,190,0.10), 0 4px 12px rgba(0,0,0,0.5)',
                    }}
                  >
                    <span className="text-[10px] font-bold uppercase tracking-[0.32em]" style={{ color: '#7cc89a' }}>
                      Kazanç
                    </span>
                    <motion.span
                      key={tumbleAccumulated}
                      initial={{ scale: 1.18, color: '#a8e0c2' }}
                      animate={{ scale: 1, color: '#ffffff' }}
                      transition={{ duration: 0.32 }}
                      className="ml-2 inline-block text-[18px] font-bold tabular-nums"
                    >
                      {formatUsdCompact(BigInt(tumbleAccumulated))}
                    </motion.span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Center-screen win counter — visible while celebrating */}
            <AnimatePresence>
              {lastWin > 0 && !showCelebration && !fsActive && !activation && !spinning && (
                <motion.div
                  key={lastWin}
                  initial={{ y: 10, opacity: 0, scale: 0.92 }}
                  animate={{ y: 0, opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="pointer-events-none absolute inset-x-0 -bottom-2 flex items-center justify-center"
                >
                  <div
                    className="rounded-full border px-5 py-1.5"
                    style={{
                      borderColor: 'rgba(62, 156, 100, 0.55)',
                      background: 'linear-gradient(180deg, rgba(20, 38, 28, 0.92) 0%, rgba(8, 14, 10, 0.92) 100%)',
                      boxShadow: 'inset 0 1px 0 rgba(170,220,190,0.10), 0 4px 12px rgba(0,0,0,0.5)',
                    }}
                  >
                    <span className="text-[10px] font-bold uppercase tracking-[0.32em]" style={{ color: '#7cc89a' }}>
                      Kazanç
                    </span>
                    <span className="ml-2 text-[18px] font-bold tabular-nums" style={{ color: '#fff' }}>
                      {formatUsdCompact(BigInt(lastWin))}
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Multiplier activation, win celebration, FS entry, retrigger overlays */}
            <AnimatePresence>
              {activation && (
                <MultiplierActivation
                  multipliers={activation.multipliers}
                  baseWinCents={activation.baseWinCents}
                  finalWinCents={activation.finalWinCents}
                  onDone={() => activationResolver.current?.()}
                />
              )}
            </AnimatePresence>
            <AnimatePresence>
              {showCelebration && (
                <WinCelebration
                  tier={winTier}
                  amount={lastWin}
                  betCents={currentBetCents}
                  onDone={() => setShowCelebration(false)}
                />
              )}
            </AnimatePresence>
            <FreeSpinsEntry open={showFsEntry} />
            <RetriggerOverlay open={retriggerInfo !== null} addedSpins={retriggerInfo?.addedSpins ?? 0} />
          </div>
        </div>

        {/* ─── Dock — bottom horizontal control bar ───────────────── */}
        <div className="relative z-20 mt-5 px-3 pb-4 sm:px-5 sm:pb-5">
          <ControlDock
            betIdx={betIdx}
            setBetIdx={setBetIdx}
            mode={mode}
            setMode={setMode}
            turbo={turbo}
            setTurbo={setTurbo}
            spinning={spinning}
            insufficient={insufficient}
            insufficientBuy={insufficientBuy}
            buyCostCents={buyCostCents}
            balance={balance}
            autoSpins={autoSpins}
            onSpin={onSpinClick}
            onBuy={onBuyClick}
            onOpenAutoplay={() => setAutoplayOpen(true)}
            onStopAutoplay={() => setAutoSpins(0)}
          />
        </div>
      </div>

      <PaytableModal open={paytableOpen} onClose={() => setPaytableOpen(false)} />
      <HistoryDrawer open={historyOpen} onClose={() => setHistoryOpen(false)} rounds={recentRounds} />
      <AutoplayModal
        open={autoplayOpen}
        onClose={() => setAutoplayOpen(false)}
        onStart={(n) => setAutoSpins(n)}
      />
    </div>
  );
}

/* ─── Icon chip — used in top HUD ──────────────────────────────── */

function IconChip({ children, onClick, ariaLabel }: {
  children: React.ReactNode;
  onClick: () => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className="inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors hover:brightness-125 active:scale-95"
      style={{
        borderColor: 'rgba(255,255,255,0.12)',
        background: 'rgba(0,0,0,0.45)',
        color: 'rgba(255,255,255,0.7)',
        backdropFilter: 'blur(8px)',
      }}
    >
      {children}
    </button>
  );
}

/* ─── Control dock — bottom horizontal bar ─────────────────────── */

interface ControlDockProps {
  betIdx: number;
  setBetIdx: (n: number) => void;
  mode: 'base' | 'ante' | 'buy';
  setMode: (m: 'base' | 'ante' | 'buy') => void;
  turbo: boolean;
  setTurbo: (b: boolean) => void;
  spinning: boolean;
  insufficient: boolean;
  insufficientBuy: boolean;
  buyCostCents: number;
  balance: bigint;
  autoSpins: number;
  onSpin: () => void;
  onBuy: () => void;
  onOpenAutoplay: () => void;
  onStopAutoplay: () => void;
}

/* ─── Mat palette tokens for buttons (no neon) ──────────────────── */
const BTN = {
  // Mat sage green spin button (replaces neon emerald)
  spinTop:    '#3e9c64',
  spinMid:    '#2e7d50',
  spinBot:    '#1c5436',
  spinGlow:   'rgba(46, 125, 80, 0.45)',
  // Subdued amber for "Şansını Artır" + turbo + autoplay
  goldTop:    '#c69646',
  goldMid:    '#a07530',
  goldBot:    '#704f1d',
  goldFill:   'rgba(160, 117, 48, 0.16)',
  goldBorder: 'rgba(198, 150, 70, 0.55)',
  // Soft rose/pink for Bonus Al — Sweet Bonanza pembe esprisinden esinli ama mat
  bonusTop:    '#d97199',
  bonusMid:    '#b94d7e',
  bonusBot:    '#7c2a4d',
  bonusFill:   'rgba(185, 77, 126, 0.20)',
  bonusBorder: 'rgba(217, 113, 153, 0.62)',
  bonusIcon:   '#f1a5c2',
  bonusText:   '#f5c5d8',
} as const;

function ControlDock(props: ControlDockProps) {
  const {
    betIdx, setBetIdx, mode, setMode, turbo, setTurbo,
    spinning, insufficient, insufficientBuy, buyCostCents, balance,
    autoSpins, onSpin, onBuy, onOpenAutoplay, onStopAutoplay,
  } = props;
  const betCents = BET_STEPS_CENTS[betIdx]!;

  const decrement = useCallback(() => setBetIdx(Math.max(0, betIdx - 1)), [betIdx, setBetIdx]);
  const increment = useCallback(() => setBetIdx(Math.min(BET_STEPS_CENTS.length - 1, betIdx + 1)), [betIdx, setBetIdx]);

  const decHandlers = useLongPress(decrement, !spinning && betIdx > 0);
  const incHandlers = useLongPress(increment, !spinning && betIdx < BET_STEPS_CENTS.length - 1);

  const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([]);
  const rippleIdRef = useRef(0);
  const fireRipple = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const id = ++rippleIdRef.current;
    setRipples((prev) => [...prev, { id, x: e.clientX - rect.left, y: e.clientY - rect.top }]);
    setTimeout(() => setRipples((prev) => prev.filter((r) => r.id !== id)), DURATIONS.ripple + 100);
  }, []);

  const autoActive = autoSpins > 0;

  return (
    <div
      className="flex items-center justify-between gap-2.5 rounded-2xl border px-3 py-2.5 sm:px-4"
      style={{
        borderColor: 'rgba(255,255,255,0.06)',
        background: 'rgba(10, 7, 4, 0.78)',
        backdropFilter: 'blur(16px)',
        boxShadow: '0 8px 32px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.04)',
      }}
    >
      {/* Left — Bakiye + bet stepper */}
      <div className="flex items-center gap-3">
        <div className="hidden flex-col items-start leading-none sm:flex">
          <span className="text-[9px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
            Bakiye
          </span>
          <span className="mt-1 text-[14px] font-bold tabular-nums" style={{ color: COL.textHi }}>
            {formatUsdCompact(balance)}
          </span>
        </div>

        <div
          className="flex items-center rounded-xl border"
          style={{
            borderColor: 'rgba(255,255,255,0.08)',
            background: 'rgba(0,0,0,0.5)',
          }}
        >
          <button
            type="button"
            {...decHandlers}
            disabled={spinning || autoActive || betIdx === 0}
            className="flex h-12 w-11 items-center justify-center rounded-l-xl transition-colors hover:bg-white/5 active:bg-white/10 disabled:opacity-30"
            aria-label="Bahsi azalt"
          >
            <Minus className="h-4 w-4" style={{ color: COL.text }} />
          </button>
          <div className="flex w-[120px] flex-col items-center px-2 leading-none">
            <span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: COL.textXLo }}>
              Bahis
            </span>
            <motion.span
              key={betCents}
              initial={{ scale: 1.18, color: '#e8c989' }}
              animate={{ scale: 1, color: COL.textHi }}
              transition={{ duration: DURATIONS.betFlash / 1000 }}
              className="mt-1 text-[17px] font-bold tabular-nums"
            >
              {formatUsdCompact(BigInt(betCents))}
            </motion.span>
          </div>
          <button
            type="button"
            {...incHandlers}
            disabled={spinning || autoActive || betIdx === BET_STEPS_CENTS.length - 1}
            className="flex h-12 w-11 items-center justify-center rounded-r-xl transition-colors hover:bg-white/5 active:bg-white/10 disabled:opacity-30"
            aria-label="Bahsi arttır"
          >
            <Plus className="h-4 w-4" style={{ color: COL.text }} />
          </button>
        </div>
      </div>

      {/* Center — Bonus Al + Şansını Artır + Turbo + Autoplay */}
      <div className="flex items-center gap-2">
        {/* Bonus Al — pink/rose accent */}
        <button
          type="button"
          onClick={onBuy}
          disabled={spinning || insufficientBuy || autoActive}
          className="group relative hidden h-12 items-center gap-2 overflow-hidden rounded-xl border pl-3 pr-3.5 text-left transition-all hover:brightness-110 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 sm:inline-flex"
          style={{
            borderColor: BTN.bonusBorder,
            background: `linear-gradient(180deg, ${BTN.bonusFill} 0%, rgba(0,0,0,0.45) 100%)`,
            color: BTN.bonusText,
            boxShadow: 'inset 0 1px 0 rgba(255,200,220,0.14), 0 2px 8px rgba(0,0,0,0.4)',
          }}
        >
          <Sparkles className="h-4 w-4" strokeWidth={2} style={{ color: BTN.bonusIcon }} />
          <div className="flex flex-col leading-none">
            <span className="text-[10px] font-bold uppercase tracking-[0.18em]">Bonus Al</span>
            <span className="mt-1 text-[11px] font-semibold tabular-nums opacity-70">
              {formatUsdCompact(BigInt(buyCostCents))}
            </span>
          </div>
        </button>

        {/* Şansını Artır toggle */}
        <button
          type="button"
          onClick={() => setMode(mode === 'ante' ? 'base' : 'ante')}
          disabled={spinning || autoActive}
          className="inline-flex h-12 items-center gap-2 rounded-xl border px-3 transition-colors disabled:opacity-50"
          style={{
            borderColor: mode === 'ante' ? 'rgba(198, 150, 70, 0.55)' : 'rgba(255,255,255,0.08)',
            background: mode === 'ante' ? 'rgba(160, 117, 48, 0.14)' : 'rgba(0,0,0,0.4)',
            color: mode === 'ante' ? '#e8c989' : COL.text,
          }}
        >
          <div className="text-left leading-none">
            <div className="text-[10px] font-bold uppercase tracking-[0.18em]">Şansını Artır</div>
            <div className="mt-1 text-[10px] tabular-nums opacity-70">+25%</div>
          </div>
          <span
            className="relative inline-block h-4 w-7 shrink-0 rounded-full transition-colors"
            style={{ background: mode === 'ante' ? BTN.goldMid : 'rgba(255,255,255,0.12)' }}
          >
            <motion.span
              className="absolute top-0.5 h-3 w-3 rounded-full bg-white"
              animate={{ left: mode === 'ante' ? 14 : 2 }}
              transition={{ type: 'spring', stiffness: 500, damping: 30 }}
            />
          </span>
        </button>

        <div className="hidden h-8 w-px sm:block" style={{ background: 'rgba(255,255,255,0.06)' }} />

        {/* Turbo */}
        <button
          type="button"
          onClick={() => setTurbo(!turbo)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-all active:scale-95"
          style={{
            borderColor: turbo ? 'rgba(198, 150, 70, 0.55)' : 'rgba(255,255,255,0.08)',
            background: turbo ? 'rgba(160, 117, 48, 0.14)' : 'rgba(0,0,0,0.4)',
            color: turbo ? '#e8c989' : COL.textLo,
          }}
          aria-label="Hızlı dönüş"
          title="Hızlı dönüş"
        >
          <Zap className="h-4 w-4" strokeWidth={turbo ? 2.5 : 2} />
        </button>

        {/* Autoplay */}
        <button
          type="button"
          onClick={autoActive ? onStopAutoplay : onOpenAutoplay}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 transition-all active:scale-95"
          style={{
            borderColor: autoActive ? 'rgba(198, 150, 70, 0.6)' : 'rgba(255,255,255,0.08)',
            background: autoActive ? 'rgba(160, 117, 48, 0.16)' : 'rgba(0,0,0,0.4)',
            color: autoActive ? '#e8c989' : COL.textLo,
          }}
          aria-label={autoActive ? 'Otomatik dönüşü durdur' : 'Otomatik dönüş ayarla'}
          title={autoActive ? 'Durdur' : 'Otomatik dönüş'}
        >
          <RotateCw className="h-4 w-4" strokeWidth={2} />
          {autoActive && (
            <span className="text-[11px] font-bold tabular-nums">{autoSpins}</span>
          )}
        </button>
      </div>

      {/* Right — Spin button */}
      <motion.button
        type="button"
        onClick={(e) => { fireRipple(e); onSpin(); }}
        disabled={spinning || insufficient}
        animate={spinning || insufficient ? { scale: 1 } : { scale: [1, 1.022, 1] }}
        transition={{
          duration: DURATIONS.spinIdlePulse / 1000,
          ease: 'easeInOut',
          repeat: spinning || insufficient ? 0 : Infinity,
        }}
        whileTap={{ scale: 0.93 }}
        className="relative h-[68px] w-[68px] overflow-hidden rounded-full transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
        style={{
          background: spinning
            ? `radial-gradient(circle at 50% 30%, #1d2230 0%, #0f1217 70%)`
            : `radial-gradient(circle at 50% 28%, ${BTN.spinTop} 0%, ${BTN.spinMid} 55%, ${BTN.spinBot} 100%)`,
          boxShadow: spinning
            ? 'inset 0 0 12px rgba(0,0,0,0.6)'
            : `0 6px 20px ${BTN.spinGlow}, inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -3px 8px rgba(0,0,0,0.35)`,
        }}
        aria-label="Çevir"
      >
        <span
          className="pointer-events-none absolute inset-[3px] rounded-full"
          style={{
            border: spinning ? '1px solid rgba(255,255,255,0.06)' : '1px solid rgba(255,255,255,0.18)',
          }}
        />
        <span
          className="relative z-10 flex h-full w-full items-center justify-center"
          style={{ color: spinning ? COL.textLo : '#f5f5f5' }}
        >
          {spinning ? (
            <Loader2 className="h-6 w-6 animate-spin" strokeWidth={2.5} />
          ) : (
            <RotateCw className="h-7 w-7" strokeWidth={2.6} />
          )}
        </span>
        {ripples.map((r) => (
          <motion.span
            key={r.id}
            initial={{ opacity: 0.5, scale: 0 }}
            animate={{ opacity: 0, scale: 5 }}
            transition={{ duration: DURATIONS.ripple / 1000, ease: 'easeOut' }}
            className="pointer-events-none absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ left: r.x, top: r.y, background: 'rgba(255,255,255,0.5)' }}
          />
        ))}
      </motion.button>
    </div>
  );
}

/* ─── Autoplay setup modal ──────────────────────────────────────── */

function AutoplayModal({
  open, onClose, onStart,
}: {
  open: boolean;
  onClose: () => void;
  onStart: (count: number) => void;
}) {
  const PRESETS = [10, 25, 50, 75, 100] as const;
  const [count, setCount] = useState<number>(25);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.8)' }}
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.94, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="relative w-full max-w-[400px] overflow-hidden rounded-2xl border"
            style={{ background: COL.surface, borderColor: 'rgba(255,255,255,0.08)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: COL.border }}>
              <div className="text-[13px] font-bold uppercase tracking-[0.22em]" style={{ color: COL.textHi }}>
                Otomatik Dönüş
              </div>
              <button onClick={onClose} type="button" className="p-1" aria-label="Kapat">
                <X className="h-4 w-4" style={{ color: COL.textLo }} />
              </button>
            </div>
            <div className="p-5">
              <div className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
                Dönüş sayısı
              </div>
              <div className="mt-2 grid grid-cols-5 gap-1.5">
                {PRESETS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCount(n)}
                    className="rounded-lg border py-2 text-[13px] font-bold tabular-nums transition-colors"
                    style={{
                      borderColor: count === n ? 'rgba(198, 150, 70, 0.6)' : 'rgba(255,255,255,0.08)',
                      background: count === n ? 'rgba(160, 117, 48, 0.16)' : 'rgba(0,0,0,0.3)',
                      color: count === n ? '#e8c989' : COL.text,
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>

              <div className="mt-5 rounded-lg border p-3 text-[11px]" style={{
                borderColor: 'rgba(255,255,255,0.06)',
                background: 'rgba(0,0,0,0.3)',
                color: COL.textLo,
              }}>
                Bonus tetiklenirse otomatik dönüş durur. İstediğin zaman aynı butona basıp durdurabilirsin.
              </div>

              <button
                type="button"
                onClick={() => { onStart(count); onClose(); }}
                className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border text-[12px] font-bold uppercase tracking-[0.18em] transition-all active:scale-[0.98]"
                style={{
                  borderColor: 'rgba(198, 150, 70, 0.6)',
                  background: 'linear-gradient(180deg, rgba(160, 117, 48, 0.22) 0%, rgba(0,0,0,0.45) 100%)',
                  color: '#e8c989',
                  boxShadow: 'inset 0 1px 0 rgba(255,220,150,0.12)',
                }}
              >
                <Play className="h-4 w-4" strokeWidth={2.5} />
                Başlat ({count} dönüş)
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ─── History drawer ───────────────────────────────────────────── */

function HistoryDrawer({
  open, onClose, rounds,
}: {
  open: boolean;
  onClose: () => void;
  rounds: ReturnType<typeof useSkinBonanzaStats.getState>['rounds'];
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex justify-end"
          style={{ background: 'rgba(0,0,0,0.6)' }}
          onClick={onClose}
        >
          <motion.div
            initial={{ x: 360 }}
            animate={{ x: 0 }}
            exit={{ x: 360 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            className="h-full w-full max-w-[360px] overflow-hidden border-l"
            style={{ background: COL.surface, borderColor: COL.border }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: COL.border }}>
              <div className="inline-flex items-center gap-2 text-[14px] font-semibold" style={{ color: COL.textHi }}>
                <History className="h-3.5 w-3.5" />
                Son Spinler
              </div>
              <button onClick={onClose} type="button" className="p-1" aria-label="Kapat">
                <X className="h-4 w-4" style={{ color: COL.textLo }} />
              </button>
            </div>
            {rounds.length === 0 ? (
              <div className="px-5 py-12 text-center text-[12px]" style={{ color: COL.textLo }}>
                Henüz spin atmadın.
              </div>
            ) : (
              <div className="overflow-y-auto" style={{ maxHeight: 'calc(100vh - 56px)' }}>
                {rounds.slice(0, 60).map((r) => {
                  const win = r.payoutCents > 0;
                  const mult = r.payoutCents / Math.max(1, r.betCents);
                  return (
                    <div key={r.roundId} className="flex items-center gap-2 border-b px-5 py-2.5" style={{ borderColor: COL.border }}>
                      <span
                        className="h-7 w-1 shrink-0 rounded-full"
                        style={{ background: r.freeSpinsTriggered ? COL.gold : win ? COL.accent : COL.textXLo }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-[12px] font-medium" style={{ color: COL.text }}>
                          {formatUsdCompact(BigInt(r.betCents))}
                          {r.mode === 'ante' && <span className="text-[9px]" style={{ color: COL.accent }}>· Ante</span>}
                          {r.mode === 'buy' && <span className="text-[9px]" style={{ color: COL.gold }}>· Bonus</span>}
                          {r.freeSpinsTriggered && r.mode !== 'buy' && <span className="text-[9px]" style={{ color: COL.gold }}>· FS</span>}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[12px] font-bold tabular-nums" style={{ color: win ? COL.accent : COL.textLo }}>
                          {win ? '+' : ''}{formatUsdCompact(BigInt(r.payoutCents))}
                        </div>
                        {win && (
                          <div className="text-[9px] tabular-nums" style={{ color: COL.textXLo }}>
                            {mult.toFixed(2)}×
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
