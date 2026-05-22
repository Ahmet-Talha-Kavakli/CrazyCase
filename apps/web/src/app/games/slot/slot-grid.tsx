'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { SLOT_REELS, SLOT_ROWS, SYMBOLS, type SlotSymbol, type WinGroup } from '@crazycase/game-slot';
import { cn } from '@crazycase/ui/lib/cn';
import { SymbolTile } from './symbol-tile';

/**
 * 5×3 slot face with per-reel spin animation.
 *
 * Animation model — staggered "fake reels":
 *
 *   - Each of the 5 columns runs a CSS transform animation that scrolls a
 *     long vertical strip past the visible 3-row window. The strip is a
 *     pre-rolled random sequence of SlotSymbol that *ends* with the column's
 *     true settled symbols at the bottom of the strip, so when the
 *     animation lands the visible window happens to show the real cells.
 *
 *   - Columns are staggered: column k starts 0ms after column 0 but its
 *     duration is `baseMs + k * stagger`, producing the classic
 *     left-to-right "reels stop one after another" feel.
 *
 *   - Easing is a custom cubic-bezier that decelerates aggressively at the
 *     end so each reel "thuds" into place rather than fading.
 *
 *   - Once all five reels have settled, the grid switches into its static
 *     state: winning cells animate via the SymbolTile glow + scale pulse,
 *     and each winning group gets a floating multiplier badge.
 */

const REEL_STRIP_LENGTH = 32; // visible rows = 3, rest scrolls past
const BASE_SPIN_MS = 900;
const PER_REEL_STAGGER_MS = 220;

interface SlotGridProps {
  /** The settled 5×3 grid. While spinning we still pass the *previous* grid (or a placeholder). */
  grid: SlotSymbol[][] | null;
  /** Win groups for the settled grid. Empty/undefined while spinning. */
  wins: WinGroup[];
  /** Lifecycle state. */
  phase: 'idle' | 'spinning' | 'settled';
  /** Fires once after all 5 reels have finished. */
  onSpinComplete?: () => void;
  /** Override for tests / debug to speed the animation up. */
  spinMs?: number;
}

export function SlotGrid({ grid, wins, phase, onSpinComplete, spinMs }: SlotGridProps) {
  // Build a fresh strip per spin attempt — keyed by phase transitions so the
  // animation re-runs cleanly when the next spin starts.
  const [spinId, setSpinId] = useState(0);
  const finishCountRef = useRef(0);

  // Settled symbols per column (5 lists of length 3). Null grid → empty defaults.
  const settledColumns = useMemo<SlotSymbol[][]>(() => {
    if (grid !== null) return grid.map((col) => [...col]);
    return Array.from({ length: SLOT_REELS }, () => Array.from({ length: SLOT_ROWS }, () => SYMBOLS[0]!.symbol));
  }, [grid]);

  // Random pre-roll strip per reel. The last 3 symbols of every strip are the
  // settled cells so the visible window lands on the real result.
  const strips = useMemo<SlotSymbol[][]>(() => {
    return settledColumns.map((settled, col) => {
      const filler: SlotSymbol[] = [];
      for (let i = 0; i < REEL_STRIP_LENGTH - SLOT_ROWS; i++) {
        // Bias against using the settled symbol so the spin looks random.
        const candidate = pickRandomSymbol();
        filler.push(candidate);
      }
      return [...filler, ...settled];
    });
    // Re-seed strips when the *spinId* changes (a new spin) but keep stable
    // while idle. Settled column changes also implicitly remount via key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settledColumns, spinId]);

  // When phase enters "spinning", bump the spinId to remount each reel and
  // restart the CSS animation cleanly.
  useEffect(() => {
    if (phase === 'spinning') {
      finishCountRef.current = 0;
      setSpinId((n) => n + 1);
    }
  }, [phase]);

  const base = spinMs ?? BASE_SPIN_MS;

  const winningPositions = useMemo(() => {
    const set = new Set<string>();
    for (const w of wins) {
      for (const [c, r] of w.positions) set.add(`${c},${r}`);
    }
    return set;
  }, [wins]);

  const hasWin = wins.length > 0;
  const showWinOverlay = phase === 'settled' && hasWin;

  return (
    <div
      className="relative w-full overflow-hidden rounded-[--radius-xl] border border-[color:var(--color-separator)] bg-[radial-gradient(circle_at_50%_-30%,#26122b_0%,#0e0815_55%,#08050d_100%)] p-3 sm:p-4"
      style={{ aspectRatio: '5 / 3' }}
    >
      {/* Cabinet bezel — subtle inner shadow */}
      <div
        className="pointer-events-none absolute inset-0 rounded-[--radius-xl]"
        style={{ boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.04), inset 0 24px 60px rgba(0,0,0,0.55)' }}
      />

      <div className="relative grid h-full w-full grid-cols-5 gap-1.5 sm:gap-2">
        {settledColumns.map((columnSettled, col) => {
          const strip = strips[col]!;
          const stripHeight = strip.length;
          // Distance to translate: hide all but the last SLOT_ROWS rows.
          const offsetRows = stripHeight - SLOT_ROWS;
          const duration = base + col * PER_REEL_STAGGER_MS;
          return (
            <Reel
              key={`${col}-${spinId}`}
              col={col}
              strip={strip}
              offsetRows={offsetRows}
              phase={phase}
              durationMs={duration}
              columnSettled={columnSettled}
              winningPositions={winningPositions}
              onSettled={() => {
                finishCountRef.current += 1;
                if (finishCountRef.current === SLOT_REELS) {
                  onSpinComplete?.();
                }
              }}
            />
          );
        })}
      </div>

      {/* Win banner — floats above the grid when settled */}
      {showWinOverlay && (
        <div
          className="pointer-events-none absolute inset-x-0 -top-1 flex justify-center"
          style={{ animation: 'slot-win-banner 1.4s ease-out 0.2s both' }}
        >
          <div
            className="rounded-full border border-white/15 bg-black/60 px-3.5 py-1 text-[12px] font-semibold uppercase tracking-[0.15em] text-white backdrop-blur-md"
            style={{ boxShadow: '0 8px 24px rgba(255,200,80,0.35)' }}
          >
            BIG WIN · {wins.reduce((s, w) => s + w.multiplier, 0).toLocaleString('en-US')}×
          </div>
        </div>
      )}

      <style>{`
        @keyframes slot-win-banner {
          0%   { opacity: 0; transform: translateY(-10px); }
          20%  { opacity: 1; transform: translateY(0px); }
          100% { opacity: 0; transform: translateY(-4px); }
        }
      `}</style>
    </div>
  );
}

interface ReelProps {
  col: number;
  strip: SlotSymbol[];
  offsetRows: number;
  phase: 'idle' | 'spinning' | 'settled';
  durationMs: number;
  columnSettled: SlotSymbol[];
  winningPositions: Set<string>;
  onSettled: () => void;
}

function Reel({
  col,
  strip,
  offsetRows,
  phase,
  durationMs,
  columnSettled,
  winningPositions,
  onSettled,
}: ReelProps) {
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [settledLocal, setSettledLocal] = useState(phase !== 'spinning');

  useEffect(() => {
    setSettledLocal(phase !== 'spinning');
  }, [phase]);

  useEffect(() => {
    if (phase !== 'spinning') return;
    const el = innerRef.current;
    if (el === null) return;
    const handle = window.setTimeout(() => {
      setSettledLocal(true);
      onSettled();
    }, durationMs);
    return () => {
      window.clearTimeout(handle);
    };
    // We want this to re-run only when phase enters 'spinning' for this Reel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, durationMs]);

  // While spinning, the strip is translated upward through all `offsetRows`
  // (so the final 3 rows are what's visible). While settled we render just
  // the final 3 cells so the winning cells can pulse without strip noise.
  return (
    <div className="relative h-full w-full overflow-hidden rounded-[--radius-md] bg-black/40">
      {/* Reel groove highlights — top and bottom shadows for depth */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 z-10 h-6"
        style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0.55), rgba(0,0,0,0))' }}
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-6"
        style={{ background: 'linear-gradient(0deg, rgba(0,0,0,0.55), rgba(0,0,0,0))' }}
      />

      {!settledLocal ? (
        <div
          ref={innerRef}
          className="absolute inset-x-0 top-0 flex flex-col gap-1.5 px-1 py-1 sm:gap-2 sm:px-1.5 sm:py-1.5"
          style={{
            transform: `translateY(0%)`,
            animation: `slot-reel-spin-${col} ${durationMs}ms cubic-bezier(0.18, 0.55, 0.2, 1) forwards`,
            willChange: 'transform',
          }}
        >
          {strip.map((sym, i) => (
            <CellSlot key={i} symbol={sym} winning={false} dimmed={false} />
          ))}
        </div>
      ) : (
        <div className="absolute inset-0 flex flex-col gap-1.5 px-1 py-1 sm:gap-2 sm:px-1.5 sm:py-1.5">
          {columnSettled.map((sym, row) => {
            const isWin = winningPositions.has(`${col},${row}`);
            const dimmed = winningPositions.size > 0 && !isWin;
            return <CellSlot key={row} symbol={sym} winning={isWin} dimmed={dimmed} />;
          })}
        </div>
      )}

      {/* Inject per-reel keyframes so each column can spin a different total
         distance. The translation amount uses % of the inner element height
         which equals (REEL_STRIP_LENGTH / SLOT_ROWS) × cabinet height; we
         translate up to align the final SLOT_ROWS rows with the window. */}
      <style>{`
        @keyframes slot-reel-spin-${col} {
          0%   { transform: translateY(0%); }
          100% { transform: translateY(-${(offsetRows / 32) * 100 + 0}%); }
        }
      `}</style>
    </div>
  );
}

function CellSlot({ symbol, winning, dimmed }: { symbol: SlotSymbol; winning: boolean; dimmed: boolean }) {
  return (
    <div className={cn('relative flex-1 min-h-0 w-full')}>
      <SymbolTile symbol={symbol} winning={winning} dimmed={dimmed} size="md" />
    </div>
  );
}

/**
 * Uniform random pick — *not* weighted by SYMBOLS. The strip is only for
 * visual flash during the spin animation; the settled cells come from the
 * deterministic engine result.
 */
function pickRandomSymbol(): SlotSymbol {
  const i = Math.floor(Math.random() * SYMBOLS.length);
  return SYMBOLS[i]!.symbol;
}
