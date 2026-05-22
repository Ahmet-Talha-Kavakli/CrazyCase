'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { plinkoTier, type PlinkoStep, type PlinkoRows, type PlinkoRisk, PLINKO_MULTIPLIERS } from '@crazycase/game-plinko';

/**
 * Plinko board — SVG-based triangular peg grid + rAF ball animation.
 *
 * Geometry (canonical Stake layout):
 *
 *   For `rows` peg layers, peg-row r ∈ [0, rows-1] contains r + 3 pegs. The
 *   top row (r = 0) has 3 pegs, the bottom row (r = rows-1) has rows + 2 pegs.
 *   Below the last peg row there are `rows + 1` buckets, with each bucket
 *   horizontally centred between two adjacent pegs of the bottom row.
 *
 *   We compute peg centres in a normalised 100×H viewBox where H grows with
 *   `rows`. Ball radius and peg spacing are derived from the board width so
 *   they remain consistent across the 8/12/16 row configurations.
 *
 * Animation:
 *
 *   We start the ball one peg-radius above the top centre peg. At each tick
 *   of `requestAnimationFrame` we lerp the ball between waypoints. There are
 *   `rows + 1` segments: drop-from-top → peg0 → peg1 → … → peg(rows-1) →
 *   bucket. Each segment takes roughly the same wall-clock slice; small
 *   "deflection" easing makes the ball appear to ricochet off each peg
 *   instead of teleporting on a straight line.
 *
 *   Total duration is `durationMs` (default 2600ms — within the 2.5–3s spec).
 */

const TIER_COLOR: Record<ReturnType<typeof plinkoTier>, string> = {
  red: 'var(--color-system-red)',
  orange: 'var(--color-system-orange)',
  yellow: 'var(--color-system-yellow)',
  green: 'var(--color-system-green)',
  blue: 'var(--color-accent)',
};

interface PlinkoBoardProps {
  rows: PlinkoRows;
  risk: PlinkoRisk;
  /** When provided, the ball animates the path then stops at the bucket. */
  path: PlinkoStep[] | null;
  /** Bucket the ball is landing in. Glows while/after the ball lands. */
  bucketIndex: number | null;
  /** Drives the lifecycle: 'idle' shows the board, 'dropping' animates, 'landed' glows. */
  phase: 'idle' | 'dropping' | 'landed';
  /** Animation duration in ms. */
  durationMs?: number;
  /** Called after the animation finishes. The room uses this to settle UI state. */
  onAnimationEnd?: () => void;
}

interface BoardGeometry {
  width: number;
  height: number;
  pegRadius: number;
  ballRadius: number;
  /** [rows][pegInRow] → { x, y } */
  pegs: { x: number; y: number }[][];
  /** length rows+1 — bottom of board */
  buckets: { x: number; w: number; y: number; h: number }[];
  topStart: { x: number; y: number };
  bucketY: number;
}

function computeGeometry(rows: PlinkoRows): BoardGeometry {
  // viewBox: 100 wide, height grows ~5.4 per row plus padding.
  const PAD_X = 6;
  const TOP = 6;
  const ROW_GAP = 5.2;
  const PEG_GAP_X = 5.2; // horizontal spacing between sibling pegs (same row)
  const width = 100;
  const bottomPegCount = rows + 2;
  const bottomRowWidth = (bottomPegCount - 1) * PEG_GAP_X;
  // Centre the bottom row horizontally; all rows share the same midline.
  const midX = width / 2;
  const pegs: { x: number; y: number }[][] = [];
  for (let r = 0; r < rows; r++) {
    const count = r + 3;
    const rowWidth = (count - 1) * PEG_GAP_X;
    const startX = midX - rowWidth / 2;
    const y = TOP + r * ROW_GAP;
    const row: { x: number; y: number }[] = [];
    for (let i = 0; i < count; i++) {
      row.push({ x: startX + i * PEG_GAP_X, y });
    }
    pegs.push(row);
  }
  const bucketY = TOP + (rows - 1) * ROW_GAP + ROW_GAP * 0.85;
  const bucketCount = rows + 1;
  const bucketSpan = bottomRowWidth; // buckets align with bottom-row peg gaps
  const bucketStartX = midX - bucketSpan / 2;
  const bucketW = bucketSpan / bucketCount;
  const bucketH = Math.max(6, ROW_GAP * 1.5);
  const buckets: { x: number; w: number; y: number; h: number }[] = [];
  for (let k = 0; k < bucketCount; k++) {
    buckets.push({
      x: bucketStartX + k * bucketW,
      w: bucketW,
      y: bucketY,
      h: bucketH,
    });
  }
  const height = bucketY + bucketH + 2;
  const topStart = { x: midX, y: TOP - ROW_GAP * 0.8 };
  // Peg + ball sizing — scaled inversely to row count so the 16-row board still
  // breathes visually.
  const pegRadius = Math.max(0.45, 1.1 - rows * 0.025);
  const ballRadius = pegRadius * 1.6;
  return { width: width + PAD_X * 0, height, pegRadius, ballRadius, pegs, buckets, topStart, bucketY };
}

interface Waypoint {
  x: number;
  y: number;
}

/** Build the list of waypoints (start → each peg the ball touches → bucket). */
function buildWaypoints(geom: BoardGeometry, path: PlinkoStep[], rows: PlinkoRows): Waypoint[] {
  // We pin the ball to one peg per row: the peg at column `colIndex` of row r,
  // where colIndex starts at 1 (the middle peg of row 0's 3 pegs is index 1)
  // and increments by 1 for each 'R' step. After processing step r the ball
  // sits on row r's peg at column colIndex_r.
  const wps: Waypoint[] = [];
  wps.push(geom.topStart);
  let col = 1; // first row has 3 pegs (idx 0..2); centre is 1
  // Row 0
  wps.push(geom.pegs[0]![col]!);
  for (let r = 0; r < rows; r++) {
    const step = path[r];
    if (step === 'R') col += 1;
    // Move to next peg row OR into the bucket on the final step.
    if (r + 1 < rows) {
      const nextRow = geom.pegs[r + 1]!;
      // After a step, the column in the next row is `col` (L) or `col + 1` (R
      // handled above). The peg the ball lands on in the next row is at index
      // `col` because row r+1 has one more peg than row r.
      const target = nextRow[col]!;
      wps.push(target);
    } else {
      // Final step → bucket. Bucket index in [0, rows] = col after final step
      // mapped from the last peg row index. Bottom row (rows-1) has rows+2 pegs;
      // bucket index = col - 1 because bucket 0 sits between the 0th & 1st peg
      // of the bottom row.
      const bucketIdx = Math.max(0, Math.min(rows, col - 1));
      const b = geom.buckets[bucketIdx]!;
      wps.push({ x: b.x + b.w / 2, y: b.y + b.h * 0.55 });
    }
  }
  return wps;
}

/** Smooth bounce easing for individual peg-to-peg segments. */
function easeBounceSegment(t: number): number {
  // Ease-out-quad with a tiny apex lift mid-arc. Keeps the motion organic
  // without veering into theatrical territory.
  return 1 - (1 - t) * (1 - t);
}

export function PlinkoBoard({
  rows,
  risk,
  path,
  bucketIndex,
  phase,
  durationMs = 2600,
  onAnimationEnd,
}: PlinkoBoardProps) {
  const geom = useMemo(() => computeGeometry(rows), [rows]);
  const multipliers = PLINKO_MULTIPLIERS[rows][risk];
  const [ball, setBall] = useState<{ x: number; y: number; visible: boolean; lit: boolean }>(() => ({
    x: geom.topStart.x,
    y: geom.topStart.y,
    visible: false,
    lit: false,
  }));
  const [glowBucket, setGlowBucket] = useState<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number | null>(null);

  // Reset ball position whenever geometry changes (rows switch) and we're idle.
  useEffect(() => {
    if (phase !== 'dropping') {
      setBall({ x: geom.topStart.x, y: geom.topStart.y, visible: phase === 'landed', lit: false });
    }
  }, [geom, phase]);

  // Drive the animation.
  useEffect(() => {
    if (phase !== 'dropping' || path === null) return;
    const waypoints = buildWaypoints(geom, path, rows);
    setBall({ x: waypoints[0]!.x, y: waypoints[0]!.y, visible: true, lit: false });
    setGlowBucket(null);
    startRef.current = null;

    const segmentCount = waypoints.length - 1;
    const tick = (ts: number) => {
      if (startRef.current === null) startRef.current = ts;
      const elapsed = ts - startRef.current;
      const total = Math.max(1, durationMs);
      const overall = Math.min(1, elapsed / total);
      const cursor = overall * segmentCount;
      const segIdx = Math.min(segmentCount - 1, Math.floor(cursor));
      const segT = cursor - segIdx;
      const a = waypoints[segIdx]!;
      const b = waypoints[segIdx + 1]!;
      const eased = easeBounceSegment(segT);
      const x = a.x + (b.x - a.x) * eased;
      // Slight arc on x to suggest a parabolic bounce off the peg.
      const arcLift = Math.sin(segT * Math.PI) * (geom.pegRadius * 0.6);
      const y = a.y + (b.y - a.y) * eased - arcLift;
      setBall({ x, y, visible: true, lit: false });
      if (overall < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        // Snap to the final bucket centre.
        const last = waypoints[waypoints.length - 1]!;
        setBall({ x: last.x, y: last.y, visible: true, lit: true });
        if (bucketIndex !== null) setGlowBucket(bucketIndex);
        rafRef.current = null;
        onAnimationEnd?.();
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
    // We intentionally bind to `phase` + `path` only; geom is stable per rows.
  }, [phase, path, rows, durationMs, geom, bucketIndex, onAnimationEnd]);

  // When landing without re-running the animation (e.g. page refresh restores
  // the last round), still glow the bucket.
  useEffect(() => {
    if (phase === 'landed' && bucketIndex !== null) {
      setGlowBucket(bucketIndex);
    } else if (phase === 'idle') {
      setGlowBucket(null);
    }
  }, [phase, bucketIndex]);

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${geom.width} ${geom.height}`}
        preserveAspectRatio="xMidYMid meet"
        className="block h-auto w-full"
        role="img"
        aria-label={`Plinko ${rows} sıra ${risk} risk`}
      >
        {/* Side rails — purely decorative */}
        <defs>
          <radialGradient id="plinko-ball-grad" cx="35%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
            <stop offset="60%" stopColor="var(--color-accent)" stopOpacity="1" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0.7" />
          </radialGradient>
          <filter id="plinko-ball-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="0.9" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="plinko-bucket-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="1.4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Pegs */}
        {geom.pegs.map((row, r) =>
          row.map((p, i) => (
            <circle
              key={`peg-${r}-${i}`}
              cx={p.x}
              cy={p.y}
              r={geom.pegRadius}
              fill="rgba(255,255,255,0.85)"
              stroke="rgba(0,0,0,0.25)"
              strokeWidth={0.05}
            />
          )),
        )}

        {/* Buckets */}
        {geom.buckets.map((b, k) => {
          const m = multipliers[k] as number;
          const tier = plinkoTier(m);
          const color = TIER_COLOR[tier];
          const isGlowing = glowBucket === k;
          return (
            <g key={`bucket-${k}`}>
              <rect
                x={b.x + 0.15}
                y={b.y}
                width={b.w - 0.3}
                height={b.h}
                rx={0.7}
                ry={0.7}
                fill={color}
                fillOpacity={isGlowing ? 0.95 : 0.18}
                stroke={color}
                strokeOpacity={isGlowing ? 1 : 0.55}
                strokeWidth={0.18}
                filter={isGlowing ? 'url(#plinko-bucket-glow)' : undefined}
                style={isGlowing ? { transition: 'fill-opacity 200ms ease-out' } : undefined}
              />
              <text
                x={b.x + b.w / 2}
                y={b.y + b.h * 0.62}
                fontSize={Math.min(b.w * 0.5, b.h * 0.55)}
                textAnchor="middle"
                dominantBaseline="middle"
                fontWeight={700}
                fill={isGlowing ? '#000' : color}
                style={{ fontFamily: 'inherit' }}
              >
                {m < 1 ? m.toFixed(1) : m < 10 ? m.toFixed(1) : `${m}`}
                <tspan fontSize={Math.min(b.w * 0.3, b.h * 0.35)} dx={0.15}>×</tspan>
              </text>
            </g>
          );
        })}

        {/* Ball */}
        {ball.visible && (
          <circle
            cx={ball.x}
            cy={ball.y}
            r={geom.ballRadius}
            fill="url(#plinko-ball-grad)"
            filter="url(#plinko-ball-glow)"
            style={ball.lit ? { animation: 'plinko-ball-pulse 600ms ease-out' } : undefined}
          />
        )}
      </svg>
      <style>{`
        @keyframes plinko-ball-pulse {
          0%   { opacity: 1; }
          50%  { opacity: 0.85; }
          100% { opacity: 1; }
        }
      `}</style>
    </div>
  );
}
