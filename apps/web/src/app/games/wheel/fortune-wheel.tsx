'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { WHEEL_SEGMENTS, WHEEL_SIZE, type WheelColor } from '@crazycase/game-wheel';
import { cn } from '@crazycase/ui/lib/cn';

interface Props {
  /** Current phase. Controls whether the wheel is idle, spinning, or settled. */
  phase: 'betting' | 'spinning' | 'result';
  /** Winning segment index (0..29). Required when phase !== 'betting'. */
  winningSegment: number | null;
  /** Spin duration in milliseconds — must match the server SPINNING_DURATION_MS. */
  spinDurationMs: number;
  /** Monotonic round id — when this changes we reseed the rotation and restart animation. */
  roundId: number;
}

const ANGLE_PER_SEGMENT = 360 / WHEEL_SIZE; // 12°
const VIEWBOX = 320;
const CENTER = VIEWBOX / 2;
const OUTER_RADIUS = 150;
const INNER_RADIUS = 58; // donut hole — leaves room for the centre hub.
const POINTER_PAD = 6;

// Number of full rotations to perform during a spin (visual flair).
const SPIN_FULL_TURNS = 6;

interface RingPath {
  d: string;
  /** Centre angle (degrees from 12 o'clock, clockwise) of the segment. */
  centerAngle: number;
  color: WheelColor;
  segment: number;
}

// We render segments as donut slices with the segment centred at the angle
// (segment * 12°). Segment 0 spans (-6°..+6°) measured from the top (12 o'clock).
// The pointer sits at the top (angle 0). To "land" on segment N, we rotate the
// wheel by -N * 12° (modulo full turns + jitter) so the segment centre aligns
// with the pointer.
const RING_PATHS: readonly RingPath[] = Array.from({ length: WHEEL_SIZE }, (_, i) => {
  const startAngle = i * ANGLE_PER_SEGMENT - ANGLE_PER_SEGMENT / 2;
  const endAngle = startAngle + ANGLE_PER_SEGMENT;
  const center = i * ANGLE_PER_SEGMENT;
  return {
    d: donutSlicePath(CENTER, CENTER, OUTER_RADIUS, INNER_RADIUS, startAngle, endAngle),
    centerAngle: center,
    color: WHEEL_SEGMENTS[i]!,
    segment: i,
  };
});

export function FortuneWheel({ phase, winningSegment, spinDurationMs, roundId }: Props) {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  // The rotation we want the wheel parked at. Increases monotonically across rounds
  // so the wheel always spins in one direction.
  const [rotation, setRotation] = useState(0);
  const [transitionMs, setTransitionMs] = useState(0);
  const lastAppliedRound = useRef<number | null>(null);
  const lastBaseRotation = useRef(0);

  // Compute target rotation to land winningSegment under the pointer.
  // The pointer is at 12 o'clock (angle 0). Segment N's centre is at angle N*12°
  // measured clockwise from the top. To place that centre at the top, we rotate
  // the wheel by -N*12° plus a multiple of 360°. We also add a small per-round
  // jitter so the landing point isn't dead-centre every time.
  const targetForSegment = (segment: number, baseRotation: number, jitterSeed: number): number => {
    const baseAngle = -segment * ANGLE_PER_SEGMENT;
    const jitter = (mulberry32(jitterSeed)() - 0.5) * (ANGLE_PER_SEGMENT * 0.6);
    // Find the smallest k such that baseRotation + (turns*360) + baseAngle + jitter
    // gives at least SPIN_FULL_TURNS * 360 of rotation.
    const minDelta = SPIN_FULL_TURNS * 360;
    // Normalised current rotation mod 360.
    const curMod = ((baseRotation % 360) + 360) % 360;
    // We want final mod ≡ (baseAngle + jitter) mod 360.
    const wantMod = ((baseAngle + jitter) % 360 + 360) % 360;
    // The minimal positive delta that lands on the right mod.
    let delta = wantMod - curMod;
    if (delta < 0) delta += 360;
    // Add enough full turns to clear minDelta.
    while (delta < minDelta) delta += 360;
    return baseRotation + delta;
  };

  // Drive the animation state machine.
  useEffect(() => {
    if (phase === 'betting' || winningSegment === null) {
      // During betting: slow idle drift. We don't reset rotation — let it keep its
      // last resting value so the transition into the next spin is smooth.
      if (lastAppliedRound.current !== roundId) {
        // New round just opened — gentle nudge forward to signal a fresh round.
        lastAppliedRound.current = roundId;
        setTransitionMs(800);
        setRotation((r) => r + 8);
      }
      return;
    }

    if (phase === 'spinning') {
      if (lastAppliedRound.current === roundId && transitionMs > 1000) return;
      lastAppliedRound.current = roundId;
      const base = lastBaseRotation.current;
      const target = targetForSegment(winningSegment, base, roundId * 9973 + 17);
      lastBaseRotation.current = target;
      setTransitionMs(spinDurationMs);
      setRotation(target);
      return;
    }

    // phase === 'result' — make sure we're parked on the winner even if user
    // opened the tab during result phase.
    if (lastAppliedRound.current !== roundId) {
      lastAppliedRound.current = roundId;
      const target = targetForSegment(
        winningSegment,
        lastBaseRotation.current,
        roundId * 9973 + 17,
      );
      lastBaseRotation.current = target;
      setTransitionMs(0);
      setRotation(target);
    }
  }, [phase, winningSegment, roundId, spinDurationMs, transitionMs]);

  const transform = useMemo(
    () => ({
      transform: `rotate(${rotation}deg)`,
      transition:
        transitionMs > 0
          ? `transform ${transitionMs}ms cubic-bezier(0.16, 0.78, 0.27, 0.99)`
          : 'none',
    }),
    [rotation, transitionMs],
  );

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-b from-[color:var(--color-surface-tertiary)] via-[color:var(--color-surface-secondary)] to-[color:var(--color-surface-secondary)]">
      {/* Decorative dimmed background ring */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 m-auto h-[300px] w-[300px] rounded-full opacity-25 blur-2xl"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(255,204,0,0.45) 0%, rgba(255,59,48,0.18) 35%, transparent 70%)',
        }}
      />

      {/* Wheel + pointer wrapper */}
      <div className="relative h-[300px] w-[300px]">
        {/* Pointer at the top */}
        <Pointer phase={phase} />

        {/* Rotating wheel */}
        <div
          ref={wheelRef}
          className="absolute inset-0"
          style={{ ...transform, willChange: 'transform' }}
        >
          <svg
            viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`}
            className="h-full w-full drop-shadow-[0_18px_40px_rgba(0,0,0,0.5)]"
          >
            <defs>
              <radialGradient id="wheel-rim" cx="50%" cy="50%" r="50%">
                <stop offset="92%" stopColor="rgba(255,255,255,0.12)" />
                <stop offset="100%" stopColor="rgba(0,0,0,0.4)" />
              </radialGradient>
              <radialGradient id="wheel-hub" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(255,255,255,0.16)" />
                <stop offset="100%" stopColor="rgba(0,0,0,0.55)" />
              </radialGradient>
              {(['yellow', 'red', 'blue', 'gold'] as WheelColor[]).map((c) => (
                <linearGradient
                  key={c}
                  id={`grad-${c}`}
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="100%"
                >
                  <stop offset="0%" stopColor={GRADIENT[c].light} />
                  <stop offset="100%" stopColor={GRADIENT[c].dark} />
                </linearGradient>
              ))}
            </defs>

            {/* Outer rim */}
            <circle cx={CENTER} cy={CENTER} r={OUTER_RADIUS + 6} fill="url(#wheel-rim)" />

            {/* Segments */}
            {RING_PATHS.map((p) => {
              const isWinner =
                phase === 'result' && winningSegment !== null && p.segment === winningSegment;
              const palette = GRADIENT[p.color];
              return (
                <g key={p.segment}>
                  <path
                    d={p.d}
                    fill={`url(#grad-${p.color})`}
                    stroke="rgba(0,0,0,0.55)"
                    strokeWidth={1}
                    style={{
                      filter: isWinner
                        ? `drop-shadow(0 0 14px ${palette.glow})`
                        : undefined,
                    }}
                  />
                  {/* Multiplier label */}
                  <SegmentLabel
                    cx={CENTER}
                    cy={CENTER}
                    angle={p.centerAngle}
                    radius={(OUTER_RADIUS + INNER_RADIUS) / 2 + 4}
                    color={p.color}
                  />
                </g>
              );
            })}

            {/* Inner hub */}
            <circle cx={CENTER} cy={CENTER} r={INNER_RADIUS} fill="url(#wheel-hub)" />
            <circle
              cx={CENTER}
              cy={CENTER}
              r={INNER_RADIUS - 8}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth={1}
            />
            {/* Hub dot */}
            <circle
              cx={CENTER}
              cy={CENTER}
              r={6}
              fill="rgba(255,255,255,0.9)"
              opacity={0.9}
            />
          </svg>
        </div>

        {/* Centre hub badge (counter-rotates: stays static while wheel spins) */}
        <CenterBadge phase={phase} winningSegment={winningSegment} />
      </div>
    </div>
  );
}

function Pointer({ phase }: { phase: 'betting' | 'spinning' | 'result' }) {
  const tone =
    phase === 'spinning'
      ? 'var(--color-accent)'
      : phase === 'result'
        ? 'var(--color-system-green)'
        : 'var(--color-label-secondary)';
  return (
    <div
      className={cn(
        'pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 transition-colors duration-300',
      )}
      style={{ top: -POINTER_PAD }}
    >
      <div
        style={{
          width: 0,
          height: 0,
          borderLeft: '14px solid transparent',
          borderRight: '14px solid transparent',
          borderTop: `22px solid ${tone}`,
          filter: `drop-shadow(0 0 12px ${tone})`,
        }}
      />
      <div
        className="absolute left-1/2 top-0 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{ background: tone, boxShadow: `0 0 14px 2px ${tone}` }}
      />
    </div>
  );
}

function CenterBadge({
  phase,
  winningSegment,
}: {
  phase: 'betting' | 'spinning' | 'result';
  winningSegment: number | null;
}) {
  const showResult =
    phase === 'result' && winningSegment !== null && WHEEL_SEGMENTS[winningSegment] !== undefined;
  const color: WheelColor | null = showResult ? WHEEL_SEGMENTS[winningSegment!]! : null;
  const mult = color !== null ? MULT_LABEL[color] : null;

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
      <div
        className={cn(
          'flex h-[88px] w-[88px] flex-col items-center justify-center rounded-full border text-center transition-all duration-300',
          'border-white/10 bg-[color:var(--color-surface-elevated)]/85 backdrop-blur',
        )}
        style={{
          boxShadow: showResult
            ? `0 0 26px 4px ${color !== null ? GRADIENT[color].glow : 'transparent'}`
            : '0 8px 24px rgba(0,0,0,0.35)',
        }}
      >
        {phase === 'spinning' && (
          <>
            <div className="text-[9px] font-bold uppercase tracking-[0.2em] text-[color:var(--color-accent)]">
              Spin
            </div>
            <div className="mt-1 h-1.5 w-1.5 animate-pulse rounded-full bg-[color:var(--color-accent)]" />
          </>
        )}
        {phase === 'betting' && (
          <>
            <div className="text-[9px] font-bold uppercase tracking-[0.2em] text-[color:var(--color-label-tertiary)]">
              Wheel
            </div>
            <div className="text-[11px] font-semibold text-[color:var(--color-label-secondary)]">
              Bet
            </div>
          </>
        )}
        {showResult && mult !== null && color !== null && (
          <>
            <div
              className="text-[10px] font-bold uppercase tracking-[0.2em]"
              style={{ color: GRADIENT[color].light }}
            >
              {color}
            </div>
            <div className="text-[22px] font-extrabold tabular-nums leading-none text-white">
              {mult}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function SegmentLabel({
  cx,
  cy,
  angle,
  radius,
  color,
}: {
  cx: number;
  cy: number;
  angle: number;
  radius: number;
  color: WheelColor;
}) {
  // angle is measured clockwise from 12 o'clock (top). Convert to standard math.
  const rad = ((angle - 90) * Math.PI) / 180;
  const x = cx + radius * Math.cos(rad);
  const y = cy + radius * Math.sin(rad);
  return (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={color === 'gold' ? 13 : 11}
      fontWeight={800}
      fill="#fff"
      style={{
        textShadow: '0 1px 2px rgba(0,0,0,0.65)',
        letterSpacing: '0.04em',
      }}
      transform={`rotate(${angle} ${x} ${y})`}
    >
      {MULT_LABEL[color]}
    </text>
  );
}

const MULT_LABEL: Record<WheelColor, string> = {
  yellow: '2×',
  red: '5×',
  blue: '10×',
  gold: '50×',
};

interface ColorGradient {
  light: string;
  dark: string;
  glow: string;
}

const GRADIENT: Record<WheelColor, ColorGradient> = {
  yellow: {
    light: '#ffd64a',
    dark: '#d39000',
    glow: 'rgba(255, 204, 0, 0.55)',
  },
  red: {
    light: '#ff5b53',
    dark: '#c91e16',
    glow: 'rgba(255, 59, 48, 0.55)',
  },
  blue: {
    light: '#4aa6ff',
    dark: '#0a64c5',
    glow: 'rgba(64, 156, 255, 0.6)',
  },
  gold: {
    light: '#ffe27a',
    dark: '#b8770e',
    glow: 'rgba(255, 196, 0, 0.85)',
  },
};

// ---- SVG arc maths --------------------------------------------------------

/**
 * Build a donut slice path. Angles are degrees, measured clockwise from 12 o'clock.
 */
function donutSlicePath(
  cx: number,
  cy: number,
  rOuter: number,
  rInner: number,
  startAngle: number,
  endAngle: number,
): string {
  const startOuter = polar(cx, cy, rOuter, endAngle);
  const endOuter = polar(cx, cy, rOuter, startAngle);
  const startInner = polar(cx, cy, rInner, startAngle);
  const endInner = polar(cx, cy, rInner, endAngle);
  const largeArc = endAngle - startAngle <= 180 ? 0 : 1;
  return [
    `M ${startOuter.x} ${startOuter.y}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 0 ${endOuter.x} ${endOuter.y}`,
    `L ${startInner.x} ${startInner.y}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 1 ${endInner.x} ${endInner.y}`,
    'Z',
  ].join(' ');
}

function polar(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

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
