'use client';

import { useMemo } from 'react';
import { multiplierAt } from '@crazycase/game-crash';

interface Props {
  /** Seconds since round start. 0 when idle. */
  elapsedSec: number;
  /** Current visible multiplier. */
  multiplier: number;
  /** 'idle' | 'running' | 'crashed' */
  phase: 'idle' | 'running' | 'crashed';
  /** Crash point — only set when phase === 'crashed'. */
  crashPoint: number | null;
  /** Optional auto-cashout target to render as a guideline. */
  autoCashout: number | null;
}

const VIEW_W = 1000;
const VIEW_H = 540;
const PAD_LEFT = 36;
const PAD_RIGHT = 64;
const PAD_TOP = 32;
const PAD_BOTTOM = 32;

const PLOT_W = VIEW_W - PAD_LEFT - PAD_RIGHT;
const PLOT_H = VIEW_H - PAD_TOP - PAD_BOTTOM;

const SAMPLES = 80;
const MIN_X_SECONDS = 8;
const MIN_Y_MULTIPLIER = 2.0;

function xToPx(t: number, maxT: number): number {
  return PAD_LEFT + (t / maxT) * PLOT_W;
}

function yToPx(m: number, maxM: number): number {
  // Log scale so the curve doesn't flatten at high multipliers.
  const logMax = Math.log(maxM);
  const logM = Math.log(Math.max(1, m));
  const ratio = logMax === 0 ? 0 : logM / logMax;
  return PAD_TOP + PLOT_H - ratio * PLOT_H;
}

function gridMultipliers(maxM: number): number[] {
  // Choose 4-6 readable lines depending on the multiplier range.
  if (maxM <= 2.5) return [1.25, 1.5, 1.75, 2];
  if (maxM <= 5) return [1.5, 2, 3, 4, 5];
  if (maxM <= 10) return [2, 3, 5, 7, 10];
  if (maxM <= 25) return [2, 5, 10, 15, 20];
  if (maxM <= 100) return [2, 5, 10, 25, 50, 100];
  return [2, 5, 10, 50, 100, 250, 500];
}

export function CrashChart({ elapsedSec, multiplier, phase, crashPoint, autoCashout }: Props) {
  const { maxT, maxM, pathD, fillD, rocketX, rocketY, rocketAngle, gridLines } = useMemo(() => {
    const maxT = Math.max(MIN_X_SECONDS, elapsedSec * 1.15 + 1);
    const maxM = Math.max(MIN_Y_MULTIPLIER, multiplier * 1.15);

    const last = Math.max(elapsedSec, 0);
    const points: Array<[number, number]> = [];
    for (let i = 0; i <= SAMPLES; i++) {
      const t = (last * i) / SAMPLES;
      const m = multiplierAt(t);
      points.push([xToPx(t, maxT), yToPx(m, maxM)]);
    }

    const path =
      points.length === 0
        ? `M ${PAD_LEFT},${PAD_TOP + PLOT_H}`
        : `M ${points[0]![0]},${PAD_TOP + PLOT_H} L ${points
            .map(([x, y]) => `${x},${y}`)
            .join(' L ')}`;

    const fill =
      points.length === 0
        ? path
        : `${path} L ${points[points.length - 1]![0]},${PAD_TOP + PLOT_H} Z`;

    let rocketX = PAD_LEFT;
    let rocketY = PAD_TOP + PLOT_H;
    let rocketAngle = -45;
    if (points.length >= 2) {
      const tip = points[points.length - 1]!;
      const prev = points[points.length - 2]!;
      rocketX = tip[0];
      rocketY = tip[1];
      const dx = tip[0] - prev[0];
      const dy = tip[1] - prev[1];
      rocketAngle = (Math.atan2(dy, dx) * 180) / Math.PI;
    }

    const gridLines = gridMultipliers(maxM).map((m) => ({
      label: m < 10 ? `${m.toFixed(2).replace(/\.?0+$/, '')}×` : `${m}×`,
      y: yToPx(m, maxM),
    }));

    return { maxT, maxM, pathD: path, fillD: fill, rocketX, rocketY, rocketAngle, gridLines };
  }, [elapsedSec, multiplier]);

  const strokeColor =
    phase === 'crashed'
      ? 'var(--color-system-red)'
      : phase === 'running'
        ? 'var(--color-accent)'
        : 'var(--color-label-tertiary)';

  const autoCashoutY = autoCashout !== null ? yToPx(autoCashout, maxM) : null;

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      preserveAspectRatio="none"
      className="absolute inset-0 h-full w-full"
      aria-hidden
    >
      <defs>
        <linearGradient id="crashFillGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.35" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
        </linearGradient>
        <filter id="crashGlow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <pattern id="crashGrid" width="80" height="60" patternUnits="userSpaceOnUse">
          <path d="M 80 0 L 0 0 0 60" fill="none" stroke="var(--color-separator)" strokeWidth="0.5" opacity="0.4" />
        </pattern>
      </defs>

      <rect x={PAD_LEFT} y={PAD_TOP} width={PLOT_W} height={PLOT_H} fill="url(#crashGrid)" />

      {gridLines.map((line) => (
        <g key={line.label}>
          <line
            x1={PAD_LEFT}
            x2={VIEW_W - PAD_RIGHT}
            y1={line.y}
            y2={line.y}
            stroke="var(--color-separator)"
            strokeWidth="0.5"
            strokeDasharray="3 6"
            opacity="0.5"
          />
          <text
            x={VIEW_W - PAD_RIGHT + 8}
            y={line.y + 4}
            fontSize="13"
            fill="var(--color-label-tertiary)"
            fontFamily="var(--font-sans)"
            fontWeight="500"
          >
            {line.label}
          </text>
        </g>
      ))}

      {autoCashoutY !== null && (
        <g>
          <line
            x1={PAD_LEFT}
            x2={VIEW_W - PAD_RIGHT}
            y1={autoCashoutY}
            y2={autoCashoutY}
            stroke="var(--color-system-green)"
            strokeWidth="1"
            strokeDasharray="6 4"
            opacity="0.6"
          />
          <text
            x={PAD_LEFT + 6}
            y={autoCashoutY - 6}
            fontSize="11"
            fill="var(--color-system-green)"
            fontFamily="var(--font-sans)"
            fontWeight="600"
          >
            Otomatik {autoCashout!.toFixed(2)}×
          </text>
        </g>
      )}

      <line
        x1={PAD_LEFT}
        x2={PAD_LEFT}
        y1={PAD_TOP}
        y2={PAD_TOP + PLOT_H}
        stroke="var(--color-separator)"
        strokeWidth="0.5"
        opacity="0.6"
      />
      <line
        x1={PAD_LEFT}
        x2={VIEW_W - PAD_RIGHT}
        y1={PAD_TOP + PLOT_H}
        y2={PAD_TOP + PLOT_H}
        stroke="var(--color-separator)"
        strokeWidth="0.5"
        opacity="0.6"
      />

      {elapsedSec > 0 && (
        <>
          <path d={fillD} fill="url(#crashFillGradient)" />
          <path
            d={pathD}
            fill="none"
            stroke={strokeColor}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#crashGlow)"
          />
        </>
      )}

      {phase === 'running' && elapsedSec > 0 && (
        <g transform={`translate(${rocketX} ${rocketY}) rotate(${rocketAngle})`}>
          <circle r="14" fill={strokeColor} opacity="0.18" filter="url(#crashGlow)" />
          <polygon points="14,0 -10,-7 -6,0 -10,7" fill={strokeColor} filter="url(#crashGlow)" />
        </g>
      )}

      {phase === 'crashed' && crashPoint !== null && (
        <g transform={`translate(${rocketX} ${rocketY})`}>
          <circle r="18" fill="var(--color-system-red)" opacity="0.25" />
          <circle r="6" fill="var(--color-system-red)" />
        </g>
      )}
    </svg>
  );
}
