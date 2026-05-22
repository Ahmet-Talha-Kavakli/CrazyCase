'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { WHEEL_ORDER, WHEEL_SIZE, type RouletteColor } from '@crazycase/game-roulette';
import { cn } from '@crazycase/ui/lib/cn';

interface Props {
  /** Current phase. Controls whether the strip is idle, spinning, or settled on the winner. */
  phase: 'betting' | 'spinning' | 'result';
  /** Winning slot index (0..14). Required when phase !== 'betting'. */
  winningSlot: number | null;
  /** Spin duration in milliseconds — must match the server SPINNING_DURATION_MS. */
  spinDurationMs: number;
  /** Monotonic round id — when this changes we reseed the strip and restart animation. */
  roundId: number;
}

// Each tile is a fixed width. The whole strip is built from repeating cycles
// of WHEEL_ORDER so the centre indicator always has tiles visible on both
// sides of the target. 60+ tiles, centred on slot offset = (cycles/2) * 15.
const TILE_WIDTH = 72;
const TILE_GAP = 6;
const TILE_STRIDE = TILE_WIDTH + TILE_GAP;
const CYCLES = 7; // 7 * 15 = 105 tiles — plenty of runway.
const TARGET_CYCLE = 5; // land in the 6th cycle so there's history to the left and runway right
const TOTAL_TILES = CYCLES * WHEEL_SIZE;

interface RenderTile {
  key: string;
  color: RouletteColor;
  /** Absolute index into the long strip (0..TOTAL_TILES-1). */
  absoluteIndex: number;
  /** Slot 0..14 within the wheel. */
  slot: number;
}

const TILES: readonly RenderTile[] = Array.from({ length: TOTAL_TILES }, (_, i) => {
  const slot = i % WHEEL_SIZE;
  return {
    key: `t-${i}`,
    color: WHEEL_ORDER[slot]!,
    absoluteIndex: i,
    slot,
  };
});

export function RouletteWheel({ phase, winningSlot, spinDurationMs, roundId }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const [containerW, setContainerW] = useState(0);
  const [animState, setAnimState] = useState<{
    fromOffset: number;
    toOffset: number;
    durationMs: number;
    transitionRoundId: number;
  } | null>(null);

  // Measure container width.
  useEffect(() => {
    if (containerRef.current === null) return;
    const el = containerRef.current;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry !== undefined) setContainerW(entry.contentRect.width);
    });
    ro.observe(el);
    setContainerW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // Compute the resting offset (translateX) that centres a given slot in the
  // 6th cycle plus a small per-round jitter so the visual landing point isn't
  // exactly identical between rounds at the same colour.
  const computeOffsetForSlot = useMemo(
    () =>
      (slot: number, jitterSeed: number): number => {
        const targetTile = TARGET_CYCLE * WHEEL_SIZE + slot;
        // Centre of tile at absolute index `targetTile`:
        const tileCentre = targetTile * TILE_STRIDE + TILE_WIDTH / 2;
        // We want the tile centre to align with the container centre.
        // jitter: ±28% of a tile width so the indicator doesn't always land on the dead-centre.
        const jitter = ((mulberry32(jitterSeed)() - 0.5) * 2) * (TILE_WIDTH * 0.28);
        const containerCentre = containerW / 2;
        return containerCentre - tileCentre + jitter;
      },
    [containerW],
  );

  // Resting offset for "no spin" (idle/betting) — centre on the green slot.
  const idleOffset = useMemo(() => computeOffsetForSlot(0, 0), [computeOffsetForSlot]);

  // Drive the animation state machine.
  useEffect(() => {
    if (containerW === 0) return;

    if (phase === 'betting' || winningSlot === null) {
      // Smoothly drift to idle resting position for the new round, no big spin.
      setAnimState({
        fromOffset: animState?.toOffset ?? idleOffset,
        toOffset: idleOffset,
        durationMs: 600,
        transitionRoundId: roundId,
      });
      return;
    }

    if (phase === 'spinning') {
      // Already animated for this round? Don't restart.
      if (animState !== null && animState.transitionRoundId === roundId && animState.durationMs > 1000) {
        return;
      }
      const target = computeOffsetForSlot(winningSlot, roundId);
      setAnimState({
        fromOffset: animState?.toOffset ?? idleOffset,
        toOffset: target,
        durationMs: spinDurationMs,
        transitionRoundId: roundId,
      });
      return;
    }

    // phase === 'result' — make sure we're parked on the winner (in case the
    // user only opened the tab during result phase and missed the spin).
    if (animState === null || animState.transitionRoundId !== roundId) {
      const target = computeOffsetForSlot(winningSlot, roundId);
      setAnimState({
        fromOffset: target,
        toOffset: target,
        durationMs: 0,
        transitionRoundId: roundId,
      });
    }
  }, [phase, winningSlot, roundId, containerW, computeOffsetForSlot, idleOffset, spinDurationMs, animState]);

  // Compose the transform style.
  const transformStyle = useMemo(() => {
    if (animState === null) return { transform: `translate3d(${idleOffset}px,0,0)` };
    return {
      transform: `translate3d(${animState.toOffset}px,0,0)`,
      transition:
        animState.durationMs > 0
          ? `transform ${animState.durationMs}ms cubic-bezier(0.16, 0.78, 0.27, 0.99)`
          : 'none',
    };
  }, [animState, idleOffset]);

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full select-none overflow-hidden bg-gradient-to-b from-[color:var(--color-surface-tertiary)] to-[color:var(--color-surface-secondary)]"
    >
      {/* Side fades */}
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-24 bg-gradient-to-r from-[color:var(--color-surface-secondary)] to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-24 bg-gradient-to-l from-[color:var(--color-surface-secondary)] to-transparent" />

      {/* Centre indicator — a glowing vertical line + arrow */}
      <CenterIndicator phase={phase} />

      {/* Strip */}
      <div
        ref={stripRef}
        className="absolute top-1/2 left-0 flex -translate-y-1/2 items-center"
        style={{ gap: `${TILE_GAP}px`, ...transformStyle, willChange: 'transform' }}
      >
        {TILES.map((tile) => (
          <Tile
            key={tile.key}
            color={tile.color}
            slot={tile.slot}
            isWinner={
              phase === 'result' &&
              winningSlot !== null &&
              tile.absoluteIndex === TARGET_CYCLE * WHEEL_SIZE + winningSlot
            }
          />
        ))}
      </div>
    </div>
  );
}

function Tile({
  color,
  slot,
  isWinner,
}: {
  color: RouletteColor;
  slot: number;
  isWinner: boolean;
}) {
  const palette = COLOR_PALETTE[color];
  return (
    <div
      className={cn(
        'flex shrink-0 flex-col items-center justify-center rounded-[--radius-md] border text-center transition-[transform,box-shadow] duration-300',
        isWinner && 'scale-105',
      )}
      style={{
        width: TILE_WIDTH,
        height: TILE_WIDTH,
        background: palette.bg,
        borderColor: palette.border,
        boxShadow: isWinner ? `0 0 32px 4px ${palette.glow}` : `inset 0 -8px 14px -8px ${palette.shadeInner}`,
      }}
    >
      <div
        className="text-[22px] font-extrabold leading-none tabular-nums"
        style={{ color: palette.text, textShadow: `0 1px 0 ${palette.shadeInner}` }}
      >
        {slot}
      </div>
      <div
        className="mt-1 text-[8px] font-semibold uppercase tracking-[0.2em]"
        style={{ color: palette.text, opacity: 0.6 }}
      >
        {color}
      </div>
    </div>
  );
}

function CenterIndicator({ phase }: { phase: 'betting' | 'spinning' | 'result' }) {
  const glow =
    phase === 'spinning'
      ? 'var(--color-accent)'
      : phase === 'result'
        ? 'var(--color-system-green)'
        : 'var(--color-label-secondary)';
  return (
    <div className="pointer-events-none absolute inset-y-0 left-1/2 z-20 -translate-x-1/2">
      <div
        className="h-full w-[2px] transition-colors duration-300"
        style={{ background: glow, boxShadow: `0 0 24px 2px ${glow}` }}
      />
      <div
        className="absolute left-1/2 top-0 -translate-x-1/2"
        style={{
          width: 0,
          height: 0,
          borderLeft: '8px solid transparent',
          borderRight: '8px solid transparent',
          borderTop: `10px solid ${glow}`,
        }}
      />
      <div
        className="absolute left-1/2 bottom-0 -translate-x-1/2"
        style={{
          width: 0,
          height: 0,
          borderLeft: '8px solid transparent',
          borderRight: '8px solid transparent',
          borderBottom: `10px solid ${glow}`,
        }}
      />
    </div>
  );
}

interface ColorPalette {
  bg: string;
  border: string;
  text: string;
  glow: string;
  shadeInner: string;
}

const COLOR_PALETTE: Record<RouletteColor, ColorPalette> = {
  red: {
    bg: 'linear-gradient(135deg, #ff5b53 0%, #d62b22 100%)',
    border: 'rgba(255,255,255,0.08)',
    text: '#ffffff',
    glow: 'rgba(255, 59, 48, 0.55)',
    shadeInner: 'rgba(0,0,0,0.35)',
  },
  black: {
    bg: 'linear-gradient(135deg, #2a2a2e 0%, #0c0c0e 100%)',
    border: 'rgba(255,255,255,0.06)',
    text: '#f2f2f7',
    glow: 'rgba(120, 120, 130, 0.45)',
    shadeInner: 'rgba(0,0,0,0.55)',
  },
  green: {
    bg: 'linear-gradient(135deg, #34d36c 0%, #1f9d4e 100%)',
    border: 'rgba(255,255,255,0.1)',
    text: '#ffffff',
    glow: 'rgba(52, 199, 89, 0.65)',
    shadeInner: 'rgba(0,0,0,0.3)',
  },
};

// Small deterministic PRNG so the per-round jitter is stable on rerender.
function mulberry32(a: number) {
  return function (): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
