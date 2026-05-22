'use client';

import { useMemo } from 'react';
import { multiplierAt } from '@crazycase/game-crash';

interface Props {
  /** Seconds since round start. 0 when idle/betting. */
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

// Logical-space pixels per unit. The plane moves at a steady X velocity; Y is
// log-scaled so growth above 10× still fits in the same screen budget.
const PX_PER_SECOND = 90;
const PX_PER_LOG_E = 220;
const VIEW_W = 1200;
const VIEW_H = 540;
const PAD_LEFT = 36;
const PAD_RIGHT = 64;
const PAD_TOP = 32;
const PAD_BOTTOM = 32;
const PLOT_W = VIEW_W - PAD_LEFT - PAD_RIGHT;
const PLOT_H = VIEW_H - PAD_TOP - PAD_BOTTOM;
const CURVE_SAMPLES = 96;

// Camera target — the plane sits at this fraction of the visible plot. The
// viewport scrolls past these thresholds so the plane keeps "flying" instead of
// freezing at the right edge.
const CAMERA_X_TARGET = 0.55;
const CAMERA_Y_TARGET = 0.42;

function planePosition(elapsed: number, mult: number): { x: number; y: number } {
  const x = elapsed * PX_PER_SECOND;
  const y = -Math.log(Math.max(1, mult)) * PX_PER_LOG_E;
  return { x, y };
}

function cameraOrigin(plane: { x: number; y: number }): { x: number; y: number } {
  // X: scroll only after the plane passes CAMERA_X_TARGET so the round visibly
  // starts on the left of the chart and the plane appears to move forward.
  const cameraX = Math.max(0, plane.x - PLOT_W * CAMERA_X_TARGET);
  // Y: plane.y is negative (negated log). Camera origin sits BELOW the plane by
  // PLOT_H * (1 - CAMERA_Y_TARGET) screen pixels so the plane lands at the
  // configured visual fraction from the top. Clamped to <= 0 so the t=0 base of
  // the curve stays on the bottom edge until the plane needs to scroll past it.
  const cameraY = Math.min(0, plane.y + PLOT_H * (1 - CAMERA_Y_TARGET));
  return { x: cameraX, y: cameraY };
}

function logicalToScreen(p: { x: number; y: number }, cam: { x: number; y: number }) {
  return {
    sx: PAD_LEFT + (p.x - cam.x),
    sy: PAD_TOP + PLOT_H + (p.y - cam.y),
  };
}

function multiplierGuides(camY: number): number[] {
  // Logical-y at the bottom of the plot is camY; at the top it is camY - PLOT_H.
  // Multiplier = exp(-y / PX_PER_LOG_E), so visible log range derived from camY.
  const minLog = -camY / PX_PER_LOG_E;
  const maxLog = (PLOT_H - camY) / PX_PER_LOG_E;
  const candidates = [1.1, 1.25, 1.5, 2, 3, 5, 7, 10, 15, 25, 50, 100, 250, 1000];
  return candidates.filter((m) => {
    const ln = Math.log(m);
    return ln >= minLog && ln <= maxLog;
  });
}

export function CrashChart({ elapsedSec, multiplier, phase, crashPoint, autoCashout }: Props) {
  const view = useMemo(() => {
    const plane = planePosition(elapsedSec, multiplier);
    const cam = cameraOrigin(plane);

    const points: Array<{ sx: number; sy: number }> = [];
    for (let i = 0; i <= CURVE_SAMPLES; i++) {
      const t = (elapsedSec * i) / CURVE_SAMPLES;
      const m = multiplierAt(t);
      const screen = logicalToScreen(planePosition(t, m), cam);
      points.push(screen);
    }

    const planeScreen = logicalToScreen(plane, cam);
    let rotation = -25;
    if (points.length >= 2) {
      const a = points[points.length - 2]!;
      const b = points[points.length - 1]!;
      rotation = (Math.atan2(b.sy - a.sy, b.sx - a.sx) * 180) / Math.PI;
    }

    const tickStartSec = Math.floor(cam.x / PX_PER_SECOND / 2) * 2;
    const tickEndSec = Math.ceil((cam.x + PLOT_W) / PX_PER_SECOND / 2) * 2;
    const xTicks: { sx: number; label: string }[] = [];
    for (let t = tickStartSec; t <= tickEndSec; t += 2) {
      if (t < 0) continue;
      const screen = logicalToScreen({ x: t * PX_PER_SECOND, y: 0 }, cam);
      xTicks.push({ sx: screen.sx, label: `${t}s` });
    }

    const guides = multiplierGuides(cam.y).map((m) => {
      const screen = logicalToScreen({ x: 0, y: -Math.log(m) * PX_PER_LOG_E }, cam);
      return { m, sy: screen.sy };
    });

    const path =
      points.length === 0
        ? `M ${PAD_LEFT},${PAD_TOP + PLOT_H}`
        : `M ${points[0]!.sx},${points[0]!.sy} ${points
            .slice(1)
            .map((p) => `L ${p.sx},${p.sy}`)
            .join(' ')}`;

    const fill =
      points.length === 0
        ? path
        : `${path} L ${points[points.length - 1]!.sx},${PAD_TOP + PLOT_H + 100} L ${points[0]!.sx},${PAD_TOP + PLOT_H + 100} Z`;

    const autoCashoutSy =
      autoCashout !== null && autoCashout > 1.0
        ? logicalToScreen({ x: 0, y: -Math.log(autoCashout) * PX_PER_LOG_E }, cam).sy
        : null;

    return { path, fill, planeScreen, rotation, xTicks, guides, autoCashoutSy };
  }, [elapsedSec, multiplier, autoCashout]);

  const strokeColor =
    phase === 'crashed'
      ? 'var(--color-system-red)'
      : phase === 'running'
        ? 'var(--color-accent)'
        : 'var(--color-label-tertiary)';

  const showPlane = phase === 'running' && elapsedSec > 0;
  const showBust = phase === 'crashed' && crashPoint !== null;

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      preserveAspectRatio="none"
      className="absolute inset-0 h-full w-full"
      aria-hidden
    >
      <defs>
        <linearGradient id="crashFillGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.4" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
        </linearGradient>
        <linearGradient id="crashSkyGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.08" />
          <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0" />
        </linearGradient>
        <filter id="crashGlow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="planeShadow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feOffset in="blur" dx="0" dy="2" result="offset" />
          <feMerge>
            <feMergeNode in="offset" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <clipPath id="crashPlot">
          <rect x={PAD_LEFT} y={PAD_TOP} width={PLOT_W} height={PLOT_H} />
        </clipPath>
      </defs>

      <rect
        x={PAD_LEFT}
        y={PAD_TOP}
        width={PLOT_W}
        height={PLOT_H}
        fill="url(#crashSkyGradient)"
      />

      <g clipPath="url(#crashPlot)">
        {view.xTicks.map((tick) => (
          <line
            key={`x-${tick.label}`}
            x1={tick.sx}
            x2={tick.sx}
            y1={PAD_TOP}
            y2={PAD_TOP + PLOT_H}
            stroke="var(--color-separator)"
            strokeWidth="0.5"
            strokeDasharray="2 8"
            opacity="0.35"
          />
        ))}

        {view.guides.map((g) => (
          <line
            key={`y-${g.m}`}
            x1={PAD_LEFT}
            x2={VIEW_W - PAD_RIGHT}
            y1={g.sy}
            y2={g.sy}
            stroke="var(--color-separator)"
            strokeWidth="0.5"
            strokeDasharray="3 6"
            opacity="0.5"
          />
        ))}

        {view.autoCashoutSy !== null && (
          <line
            x1={PAD_LEFT}
            x2={VIEW_W - PAD_RIGHT}
            y1={view.autoCashoutSy}
            y2={view.autoCashoutSy}
            stroke="var(--color-system-green)"
            strokeWidth="1"
            strokeDasharray="6 4"
            opacity="0.7"
          />
        )}

        {elapsedSec > 0 && (
          <>
            <path d={view.fill} fill="url(#crashFillGradient)" />
            <path
              d={view.path}
              fill="none"
              stroke={strokeColor}
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              filter="url(#crashGlow)"
            />
          </>
        )}

        {showPlane && (
          <g
            transform={`translate(${view.planeScreen.sx} ${view.planeScreen.sy}) rotate(${view.rotation})`}
          >
            <Plane color={strokeColor} />
          </g>
        )}

        {showBust && (
          <g transform={`translate(${view.planeScreen.sx} ${view.planeScreen.sy})`}>
            <circle r="26" fill="var(--color-system-red)" opacity="0.18" />
            <circle r="14" fill="var(--color-system-red)" opacity="0.4" />
            <circle r="6" fill="var(--color-system-red)" />
          </g>
        )}
      </g>

      {view.guides.map((g) => (
        <text
          key={`y-label-${g.m}`}
          x={VIEW_W - PAD_RIGHT + 8}
          y={g.sy + 4}
          fontSize="13"
          fill="var(--color-label-tertiary)"
          fontFamily="var(--font-sans)"
          fontWeight="500"
        >
          {g.m < 10 ? `${g.m.toFixed(2).replace(/\.?0+$/, '')}×` : `${g.m}×`}
        </text>
      ))}

      {view.autoCashoutSy !== null && (
        <text
          x={PAD_LEFT + 8}
          y={view.autoCashoutSy - 6}
          fontSize="11"
          fill="var(--color-system-green)"
          fontFamily="var(--font-sans)"
          fontWeight="600"
        >
          Otomatik {autoCashout!.toFixed(2)}×
        </text>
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
    </svg>
  );
}

function Plane({ color }: { color: string }) {
  return (
    <g filter="url(#planeShadow)">
      <circle r="22" fill={color} opacity="0.12" />
      <g fill={color}>
        <path d="M 18 0 L -4 -3 L -10 -3 L -14 -2 L -14 -1 L -2 0 L -14 1 L -14 2 L -10 3 L -4 3 Z" />
        <path d="M -2 -2 L 2 -10 L 5 -10 L 4 -2 Z" />
        <path d="M -2 2 L 2 10 L 5 10 L 4 2 Z" />
        <path d="M -7 -3 L -10 -6 L -8 -6 L -5 -3 Z" opacity="0.85" />
        <path d="M -7 3 L -10 6 L -8 6 L -5 3 Z" opacity="0.85" />
      </g>
      <path d="M 18 0 L 22 -1 L 22 1 Z" fill="#ffffff" opacity="0.9" />
    </g>
  );
}
