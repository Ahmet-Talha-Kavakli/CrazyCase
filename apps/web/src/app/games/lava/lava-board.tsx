'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@crazycase/ui/lib/cn';
import { CELL_COLORS } from './lava-constants';

type Phase = 'betting' | 'reveal' | 'settled';

// Deterministic shimmer delays so React doesn't re-randomise per render.
const SHIMMER_DELAYS = [0.0, 1.8, 0.9, 2.4, 0.3, 1.4, 2.1, 0.6];

export interface CellOccupant {
  playerId: string;
  username: string;
  avatarColor: string;
  isBot: boolean;
  isSelf: boolean;
}

interface Props {
  phase: Phase;
  selectedCell: number | null;
  lavaCells: number[];
  revealOrder: number[];
  canPick: boolean;
  busted: boolean;
  won: boolean;
  phaseStartedAt: number;
  occupants: Record<number, CellOccupant[]>;
  onPickCell: (cellIndex: number) => void;
}

export function LavaBoard({
  phase,
  selectedCell,
  lavaCells,
  revealOrder,
  canPick,
  busted,
  won,
  phaseStartedAt,
  occupants,
  onPickCell,
}: Props) {
  const showLava = phase === 'reveal' || phase === 'settled';
  const lavaSet = new Set(lavaCells);

  // Lock reveal start so settled phase doesn't reset the stagger.
  const revealStartRef = useRef<number | null>(null);
  if (phase === 'reveal' && revealStartRef.current === null) {
    revealStartRef.current = phaseStartedAt;
  }
  if (phase === 'betting') {
    revealStartRef.current = null;
  }

  const [, setTick] = useState(0);
  useEffect(() => {
    if (phase !== 'reveal') return;
    const id = setInterval(() => setTick((t) => t + 1), 60);
    return () => clearInterval(id);
  }, [phase, phaseStartedAt]);

  const baseRevealAt = revealStartRef.current ?? phaseStartedAt;
  const sinceReveal =
    phase === 'reveal' || phase === 'settled' ? Date.now() - baseRevealAt : 9999;

  const STEP_MS = 300;
  const stepFor = new Map<number, number>();
  revealOrder.forEach((cellIdx, k) => stepFor.set(cellIdx, k));

  // Stable random shimmer delays per cell (0-3.5s) — so the shimmer ripples
  // around the board instead of all cells flashing in unison.
  const shimmerDelays = SHIMMER_DELAYS;

  return (
    <div className="grid h-full grid-cols-4 gap-2 sm:gap-3">
      {CELL_COLORS.map((c, idx) => {
        const isSelected = selectedCell === idx;
        const isLava = showLava && lavaSet.has(idx);
        const isSafeRevealed = showLava && !lavaSet.has(idx);
        const cellOccupants = occupants[idx] ?? [];
        // Dim non-selected cells when player has picked one, so the selection
        // pops visually.
        const isDimmed =
          !showLava && selectedCell !== null && !isSelected;

        const orderStep = stepFor.get(idx) ?? idx;
        const revealDelay = orderStep * STEP_MS;
        const revealed = sinceReveal >= revealDelay;

        return (
          <button
            key={idx}
            type="button"
            disabled={!canPick}
            onClick={() => canPick && onPickCell(idx)}
            className={cn(
              'group relative aspect-[5/4] overflow-hidden rounded-2xl transition-all duration-300',
              canPick && 'cursor-pointer hover:scale-[1.025] active:scale-[0.98]',
              !canPick && 'cursor-default',
              // Selected cell: pop forward + glow halo
              isSelected && !showLava && 'scale-[1.06] animate-lava-pulse z-10',
              isSelected && !showLava && 'ring-4 ring-[var(--color-accent)] ring-offset-2 ring-offset-[var(--color-surface-primary)]',
              // Non-selected cells fade slightly when a selection exists
              isDimmed && 'scale-[0.96] opacity-55 saturate-75',
              isSafeRevealed && revealed && won && isSelected && 'animate-lava-safe-glow',
            )}
            style={{
              backgroundColor: c.bg,
              boxShadow: isSelected
                ? `0 16px 40px ${c.glow}, 0 0 0 4px ${c.bg}, 0 0 28px ${c.glow}`
                : '0 6px 18px rgba(0,0,0,0.10), 0 0 0 1px rgba(0,0,0,0.05)',
            }}
          >
            {/* Subtle glossy shading */}
            <span
              className="pointer-events-none absolute inset-0 rounded-2xl"
              style={{
                background:
                  'linear-gradient(160deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0) 40%, rgba(0,0,0,0.12) 100%)',
              }}
            />

            {/* Idle shimmer (betting phase only) — sweeping diagonal highlight */}
            {phase === 'betting' && (
              <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
                <span
                  className="absolute inset-y-0 w-1/2 animate-lava-cell-shimmer"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.55) 50%, transparent 100%)',
                    animationDelay: `${shimmerDelays[idx] ?? 0}s`,
                  }}
                />
              </span>
            )}

            {/* Selected check badge — only visible while cases are closed */}
            {isSelected && !showLava && (
              <span className="pointer-events-none absolute right-1.5 top-1.5 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-[var(--color-accent)] text-white shadow-lg ring-2 ring-white">
                <svg
                  viewBox="0 0 16 16"
                  className="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 8.5L6.5 12L13 4" />
                </svg>
              </span>
            )}

            {/* Avatars on closed cells */}
            {!showLava && cellOccupants.length > 0 && (
              <CellAvatarStack occupants={cellOccupants} burning={false} />
            )}

            {/* Burning avatars on lava cells */}
            {isLava && revealed && cellOccupants.length > 0 && (
              <CellAvatarStack occupants={cellOccupants} burning={true} />
            )}

            {/* Lava rising */}
            {isLava && revealed && <LavaOverlay />}

            {/* Safe — green rising flame */}
            {isSafeRevealed && revealed && <SafeOverlay />}

            {/* Bust ring */}
            {busted && isSelected && (
              <span className="pointer-events-none absolute inset-0 rounded-2xl ring-4 ring-[var(--color-lava)]" />
            )}
          </button>
        );
      })}
    </div>
  );
}

function CellAvatarStack({
  occupants,
  burning,
}: {
  occupants: CellOccupant[];
  burning: boolean;
}) {
  const visible = occupants.slice(0, 4);
  const extra = occupants.length - visible.length;
  return (
    <div
      className={cn(
        'pointer-events-none absolute left-1/2 top-1.5 z-10 flex -translate-x-1/2 -space-x-2',
        burning && 'animate-lava-avatar-burn',
      )}
    >
      {visible.map((o) => (
        <span
          key={o.playerId}
          title={o.username}
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-full border-2 text-[10px] font-bold text-white shadow-md',
            o.isSelf ? 'border-white ring-2 ring-[var(--color-accent)]' : 'border-white',
          )}
          style={{ backgroundColor: o.avatarColor }}
        >
          {o.username.slice(0, 2).toUpperCase()}
        </span>
      ))}
      {extra > 0 && (
        <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-black/60 text-[10px] font-bold text-white shadow-md">
          +{extra}
        </span>
      )}
    </div>
  );
}

// Each flame tongue has a horizontal position, width, height ratio, and
// animation timing. Overlapping tongues span the full width edge to edge so
// no part of the cell is left without flame coverage.
const FLAME_TONGUES = [
  { left: -10, width: 45, heightPct: 78, delay: 0,    duration: 0.50 },
  { left: 18,  width: 48, heightPct: 92, delay: 0.10, duration: 0.45 },
  { left: 38,  width: 42, heightPct: 100, delay: 0.05, duration: 0.55 },
  { left: 58,  width: 48, heightPct: 88, delay: 0.18, duration: 0.48 },
  { left: 78,  width: 45, heightPct: 80, delay: 0.08, duration: 0.52 },
];

function LavaOverlay() {
  return (
    <span className="pointer-events-none absolute inset-0 overflow-hidden animate-lava-flame-ignite">
      {/* Dark ember base — the smouldering pool at the bottom of the cell. */}
      <span
        className="absolute inset-x-0 bottom-0 h-1/3"
        style={{
          background:
            'linear-gradient(to top, #450a0a 0%, #7f1d1d 60%, rgba(127,29,29,0) 100%)',
        }}
      />

      {/* Individual flame tongues, each licking upward independently. */}
      {FLAME_TONGUES.map((t, i) => (
        <span
          key={i}
          className="absolute bottom-0 animate-lava-flame-tongue"
          style={{
            left: `${t.left}%`,
            width: `${t.width}%`,
            height: `${t.heightPct}%`,
            animationDelay: `${t.delay}s`,
            animationDuration: `${t.duration}s`,
            // Tapered flame shape: wide at base, narrow at top.
            clipPath: 'polygon(0% 100%, 100% 100%, 92% 80%, 78% 55%, 88% 32%, 62% 12%, 50% 0%, 38% 18%, 18% 38%, 28% 60%, 8% 80%)',
            background:
              'radial-gradient(ellipse at 50% 90%, #fef3c7 0%, #fbbf24 8%, #f97316 20%, #ef4444 38%, #b91c1c 58%, #7f1d1d 78%, transparent 100%)',
            filter: 'blur(0.5px)',
            mixBlendMode: 'screen',
          }}
        />
      ))}

      {/* Inner bright core for extra heat */}
      <span
        className="absolute bottom-0 left-1/2 h-2/3 w-1/2 -translate-x-1/2 animate-lava-flame-tongue"
        style={{
          animationDuration: '0.4s',
          animationDelay: '0.15s',
          clipPath: 'polygon(0% 100%, 100% 100%, 80% 60%, 60% 30%, 50% 0%, 40% 30%, 20% 60%)',
          background:
            'radial-gradient(ellipse at 50% 85%, rgba(254,243,199,0.95) 0%, rgba(251,191,36,0.85) 25%, rgba(249,115,22,0.6) 50%, transparent 90%)',
          mixBlendMode: 'screen',
        }}
      />

      {/* Subtle red wash across the whole cell — shows even the safe area is on fire */}
      <span
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 100%, rgba(220,38,38,0.35) 0%, rgba(220,38,38,0.10) 50%, transparent 80%)',
        }}
      />

      {/* Rising sparks */}
      <Embers color="bg-amber-300" />
    </span>
  );
}

// Stable random params per cell-confetti piece so React doesn't re-shuffle.
const SAFE_CONFETTI_PIECES = Array.from({ length: 18 }, (_, i) => {
  // Pseudo-random but deterministic per index
  const seed = (i + 1) * 2654435761;
  const rnd = (offset: number) => ((seed * (offset + 1)) % 1000) / 1000;
  return {
    id: i,
    left: rnd(1) * 95 + 2,
    delay: rnd(2) * 0.6,
    duration: 1.0 + rnd(3) * 0.8,
    color: ['#22a06b', '#2dba7c', '#6ee7b7', '#a7f3d0', '#eab308', '#f59e3b'][
      i % 6
    ]!,
    drift: (rnd(4) - 0.5) * 30,
    rotation: rnd(5) * 720 - 360,
    size: 4 + rnd(6) * 4,
    shape: i % 3 === 0 ? 'circle' : 'rect',
  };
});

function SafeOverlay() {
  return (
    <span className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* Soft green glow tint so a winning cell still reads as "safe" at a
       *  glance, without the heavy rising bubble look. */}
      <span
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(34,160,107,0.18) 0%, rgba(34,160,107,0.05) 60%, transparent 100%)',
        }}
      />
      {/* Confetti raining from the top of the cell */}
      {SAFE_CONFETTI_PIECES.map((p) => (
        <span
          key={p.id}
          className="absolute block animate-confetti-fall"
          style={{
            left: `${p.left}%`,
            top: '-8px',
            width: `${p.size}px`,
            height: `${p.shape === 'rect' ? p.size * 0.6 : p.size}px`,
            backgroundColor: p.color,
            borderRadius: p.shape === 'circle' ? '50%' : '1.5px',
            ['--cx' as string]: `${p.drift}px`,
            ['--cy' as string]: '130px',
            ['--cr' as string]: `${p.rotation}deg`,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            animationTimingFunction: 'cubic-bezier(.18,.69,.35,1)',
            animationIterationCount: 'infinite',
          }}
        />
      ))}
    </span>
  );
}

function Embers({ color }: { color: string }) {
  const positions = [10, 28, 45, 60, 78, 92];
  return (
    <span className="absolute inset-0">
      {positions.map((p, i) => (
        <span
          key={p}
          className={cn('absolute bottom-0 h-1.5 w-1.5 rounded-full animate-lava-ember', color)}
          style={{
            left: `${p}%`,
            ['--ex' as string]: `${(i % 2 === 0 ? 1 : -1) * 6}px`,
            animationDelay: `${(i * 0.18) % 1}s`,
          }}
        />
      ))}
    </span>
  );
}
