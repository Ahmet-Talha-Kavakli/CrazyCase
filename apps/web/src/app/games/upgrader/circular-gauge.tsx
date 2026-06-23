'use client';

import { useEffect, useImperativeHandle, useRef, forwardRef, useState } from 'react';

/**
 * Roulette-style circular gauge.
 *
 * Static dim ring + static emerald win-arc anchored at 12 o'clock sweeping
 * clockwise for `winProbability × 360°`. A pointer dot orbits the OUTSIDE
 * edge of the ring (so visually it "rides" the rim). At rest the pointer is
 * at 12 o'clock. On spin, it rotates clockwise around the center for
 * ~4 revolutions then settles at `roll × 360°` (0 = top).
 *
 * Rotation is applied via the SVG `transform` *attribute*, not CSS — the
 * `transform-box: fill-box` CSS approach is buggy on SVG groups and was
 * placing the pivot at the group's bounding box instead of the ring center.
 * Using `transform="rotate(deg cx cy)"` guarantees rotation about (cx, cy).
 */

export interface CircularGaugeHandle {
  spinTo(roll: number, durationMs?: number): Promise<void>;
  reset(): void;
  pulseWin(): void;
  pulseLoss(): void;
}

interface Props {
  winProbability: number;
  size?: number;
  disabled?: boolean;
  onTick?: (cycle: number) => void;
}

const SUSPENSE_REVOLUTIONS = 4;
const TICK_EVERY_DEG = 12;

export const CircularGauge = forwardRef<CircularGaugeHandle, Props>(function CircularGauge(
  { winProbability, size = 360, disabled = false, onTick },
  ref,
) {
  const pointerRef = useRef<SVGGElement | null>(null);
  const restingDegRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const [pulseState, setPulseState] = useState<'idle' | 'win' | 'loss'>('idle');

  // Geometry ---------------------------------------------------------------
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.42;
  const strokeW = Math.max(8, size * 0.034);
  // Pointer orbits the OUTSIDE edge of the ring stroke.
  const pointerOrbit = r + strokeW * 0.6 + 10;
  const circumference = 2 * Math.PI * r;

  const winProb = Math.max(0, Math.min(1, winProbability));
  const winArcLength = winProb * circumference;
  const winArcGap = circumference - winArcLength;

  function setPointerRotation(deg: number): void {
    const g = pointerRef.current;
    if (g === null) return;
    // SVG-native rotate around (cx, cy) — pivot always correct.
    g.setAttribute('transform', `rotate(${deg.toFixed(3)} ${cx} ${cy})`);
  }

  useImperativeHandle(ref, () => ({
    async spinTo(roll, durationMs = 4500) {
      cancelAnimationFrame(rafRef.current ?? 0);
      const startDeg = restingDegRef.current;
      const finalAngle = roll * 360;
      // Forward sweep with full revolutions for suspense.
      const target = startDeg + SUSPENSE_REVOLUTIONS * 360 + ((finalAngle - (startDeg % 360) + 360) % 360);
      const totalSweep = target - startDeg;
      const t0 = performance.now();
      let lastTickStep = -1;

      await new Promise<void>((resolve) => {
        const tick = () => {
          const now = performance.now();
          const t = Math.min(1, (now - t0) / durationMs);
          const e = cubicBezier(0.12, 0.68, 0.18, 0.99, t);
          const angle = startDeg + totalSweep * e;
          setPointerRotation(angle);

          const stepNow = Math.floor(angle / TICK_EVERY_DEG);
          if (stepNow !== lastTickStep && onTick !== undefined && t < 0.97) {
            lastTickStep = stepNow;
            onTick(stepNow);
          }

          if (t < 1) {
            rafRef.current = requestAnimationFrame(tick);
          } else {
            const normalised = ((finalAngle % 360) + 360) % 360;
            restingDegRef.current = normalised;
            setPointerRotation(normalised);
            resolve();
          }
        };
        rafRef.current = requestAnimationFrame(tick);
      });
    },
    reset() {
      cancelAnimationFrame(rafRef.current ?? 0);
      setPulseState('idle');
      restingDegRef.current = 0;
      setPointerRotation(0);
    },
    pulseWin() {
      setPulseState('win');
      window.setTimeout(() => setPulseState('idle'), 1500);
    },
    pulseLoss() {
      setPulseState('loss');
      window.setTimeout(() => setPulseState('idle'), 1500);
    },
  }), [onTick]);

  useEffect(() => {
    return () => { cancelAnimationFrame(rafRef.current ?? 0); };
  }, []);

  useEffect(() => {
    setPointerRotation(restingDegRef.current);
  }, []);

  // Full-circle path used for both rings.
  const topX = cx;
  const topY = cy - r;
  const bottomX = cx;
  const bottomY = cy + r;
  const circlePath =
    `M ${topX} ${topY} ` +
    `A ${r} ${r} 0 0 1 ${bottomX} ${bottomY} ` +
    `A ${r} ${r} 0 0 1 ${topX} ${topY}`;

  return (
    <div
      className="upgrader-gauge"
      data-disabled={disabled}
      data-pulse={pulseState}
      style={{ width: size, height: size, position: 'relative' }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden
        style={{ overflow: 'visible' }}
      >
        <defs>
          <linearGradient id="gaugeWinGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="55%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#059669" />
          </linearGradient>
          <filter id="gaugeGlow">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <radialGradient id="gaugePointerGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="55%" stopColor="#a7f3d0" />
            <stop offset="100%" stopColor="#10b981" />
          </radialGradient>
        </defs>

        {/* Dim background ring */}
        <path
          d={circlePath}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={strokeW}
          strokeLinecap="round"
        />

        {/* Emerald win-arc — stroke-dasharray controls visible length */}
        {winArcLength > 0 && (
          <path
            d={circlePath}
            fill="none"
            stroke="url(#gaugeWinGrad)"
            strokeWidth={strokeW}
            strokeLinecap="round"
            filter="url(#gaugeGlow)"
            style={{
              strokeDasharray: `${winArcLength} ${winArcGap}`,
              transition: 'stroke-dasharray 0.4s cubic-bezier(0.2, 1, 0.3, 1)',
            }}
          />
        )}

        {/* Faint tick dots every 30° (inside the ring) */}
        {Array.from({ length: 12 }).map((_, i) => {
          const a = (i * 30 - 90) * (Math.PI / 180);
          const tx = cx + (r - strokeW * 0.5 - 14) * Math.cos(a);
          const ty = cy + (r - strokeW * 0.5 - 14) * Math.sin(a);
          return (
            <circle key={i} cx={tx} cy={ty} r={1.5} fill="rgba(255,255,255,0.18)" />
          );
        })}

        {/* Pointer group — rotation is applied via SVG transform attribute.
            At angle=0 the inner geometry positions the pointer at 12 o'clock,
            so rotating by `deg` around (cx, cy) moves it `deg` clockwise. */}
        <g ref={pointerRef} transform={`rotate(0 ${cx} ${cy})`}>
          {/* Soft glow trail */}
          <circle
            cx={cx}
            cy={cy - pointerOrbit}
            r={7}
            fill="rgba(16, 185, 129, 0.40)"
            filter="url(#gaugeGlow)"
          />
          {/* Pointer dot */}
          <circle
            cx={cx}
            cy={cy - pointerOrbit}
            r={9}
            fill="url(#gaugePointerGrad)"
            stroke="#031410"
            strokeWidth="2"
          />
          {/* Inward chevron pointing AT the ring */}
          <polygon
            points={`${cx},${cy - pointerOrbit + 12} ${cx - 5},${cy - pointerOrbit + 4} ${cx + 5},${cy - pointerOrbit + 4}`}
            fill="#10b981"
            opacity="0.9"
          />
        </g>
      </svg>
    </div>
  );
});

function cubicBezier(p1x: number, p1y: number, p2x: number, p2y: number, t: number): number {
  const cx_ = 3 * p1x;
  const bx_ = 3 * (p2x - p1x) - cx_;
  const ax_ = 1 - cx_ - bx_;
  const cy_ = 3 * p1y;
  const by_ = 3 * (p2y - p1y) - cy_;
  const ay_ = 1 - cy_ - by_;
  const sampleX = (s: number) => ((ax_ * s + bx_) * s + cx_) * s;
  const sampleY = (s: number) => ((ay_ * s + by_) * s + cy_) * s;
  const sampleDX = (s: number) => (3 * ax_ * s + 2 * bx_) * s + cx_;
  let s = t;
  for (let i = 0; i < 8; i++) {
    const x = sampleX(s) - t;
    const dx = sampleDX(s);
    if (Math.abs(dx) < 1e-6) break;
    s -= x / dx;
  }
  return sampleY(Math.max(0, Math.min(1, s)));
}
