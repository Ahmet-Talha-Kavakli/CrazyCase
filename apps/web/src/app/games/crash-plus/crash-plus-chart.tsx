'use client';

import { useMemo } from 'react';
import { multiplierAt } from '@crazycase/game-crash-plus';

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
  /**
   * True iff the most recent crash was a Rush (1.00× instant). Triggers the
   * red lightning treatment + chart-wide red wash during the crashed phase.
   */
  rushed: boolean;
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

const CAMERA_X_TARGET = 0.55;
const CAMERA_Y_TARGET = 0.42;

const TRAIL_COUNT = 10;
const TRAIL_STEP = 0.13;

function planePosition(elapsed: number, mult: number): { x: number; y: number } {
  const x = elapsed * PX_PER_SECOND;
  const y = -Math.log(Math.max(1, mult)) * PX_PER_LOG_E;
  return { x, y };
}

function cameraOrigin(plane: { x: number; y: number }): { x: number; y: number } {
  const cameraX = Math.max(0, plane.x - PLOT_W * CAMERA_X_TARGET);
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
  const minLog = -camY / PX_PER_LOG_E;
  const maxLog = (PLOT_H - camY) / PX_PER_LOG_E;
  const candidates = [1.1, 1.25, 1.5, 2, 3, 5, 7, 10, 15, 25, 50, 100, 250, 1000];
  return candidates.filter((m) => {
    const ln = Math.log(m);
    return ln >= minLog && ln <= maxLog;
  });
}

export function CrashPlusChart({
  elapsedSec,
  multiplier,
  phase,
  crashPoint,
  autoCashout,
  rushed,
}: Props) {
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

    const trail: Array<{ sx: number; sy: number; r: number; opacity: number }> = [];
    for (let i = 1; i <= TRAIL_COUNT; i++) {
      const t = Math.max(0, elapsedSec - i * TRAIL_STEP);
      if (elapsedSec - t < 0.01) continue;
      const m = multiplierAt(t);
      const screen = logicalToScreen(planePosition(t, m), cam);
      const ratio = i / TRAIL_COUNT;
      const r = Math.max(2.5, 11 * (1 - ratio));
      const opacity = Math.max(0, 0.55 * (1 - ratio));
      trail.push({ sx: screen.sx, sy: screen.sy, r, opacity });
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

    return { path, fill, planeScreen, rotation, trail, xTicks, guides, autoCashoutSy };
  }, [elapsedSec, multiplier, autoCashout]);

  // Crash+ uses a darker palette: warmer red wash during Rush bust, and a more
  // saturated orange-red stroke even in running state to telegraph the higher
  // variance vs vanilla Crash.
  const strokeColor =
    phase === 'crashed'
      ? rushed
        ? 'var(--color-system-red)'
        : 'var(--color-system-red)'
      : phase === 'running'
        ? 'var(--color-system-orange)'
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
        <linearGradient id="crashPlusFillGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.42" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
        </linearGradient>
        <linearGradient id="crashPlusSkyGradient" x1="0" y1="0" x2="0" y2="1">
          <stop
            offset="0%"
            stopColor={rushed && phase === 'crashed' ? 'var(--color-system-red)' : 'var(--color-system-orange)'}
            stopOpacity="0.16"
          />
          <stop offset="100%" stopColor="var(--color-system-red)" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="crashPlusTrailGradient" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#ffd9b0" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#ffd9b0" stopOpacity="0" />
        </radialGradient>
        <filter id="crashPlusGlow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="7" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="crashPlusTrailBlur" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2" />
        </filter>
        <filter id="crashPlusPlaneShadow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feOffset in="blur" dx="0" dy="2" result="offset" />
          <feMerge>
            <feMergeNode in="offset" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <clipPath id="crashPlusPlot">
          <rect x={PAD_LEFT} y={PAD_TOP} width={PLOT_W} height={PLOT_H} />
        </clipPath>
      </defs>

      <rect
        x={PAD_LEFT}
        y={PAD_TOP}
        width={PLOT_W}
        height={PLOT_H}
        fill="url(#crashPlusSkyGradient)"
      />

      <g clipPath="url(#crashPlusPlot)">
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
            <path d={view.fill} fill="url(#crashPlusFillGradient)" />
            <path
              d={view.path}
              fill="none"
              stroke={strokeColor}
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              filter="url(#crashPlusGlow)"
            />
          </>
        )}

        {phase === 'running' && view.trail.length > 0 && (
          <g filter="url(#crashPlusTrailBlur)">
            {view.trail.map((t, i) => (
              <circle
                key={`trail-${i}`}
                cx={t.sx}
                cy={t.sy}
                r={t.r}
                fill="url(#crashPlusTrailGradient)"
                opacity={t.opacity}
              />
            ))}
          </g>
        )}

        {showPlane && (
          <g
            transform={`translate(${view.planeScreen.sx} ${view.planeScreen.sy}) rotate(${view.rotation})`}
            style={{ animation: 'crash-plane-bob 1.2s ease-in-out infinite' }}
          >
            <Plane color={strokeColor} />
          </g>
        )}

        {showBust && (
          <g transform={`translate(${view.planeScreen.sx} ${view.planeScreen.sy})`}>
            <circle r="36" fill="var(--color-system-red)" opacity="0.12">
              <animate attributeName="r" from="14" to={rushed ? '88' : '52'} dur="0.6s" fill="freeze" />
              <animate attributeName="opacity" from="0.45" to="0" dur="0.6s" fill="freeze" />
            </circle>
            <circle r="22" fill="var(--color-system-red)" opacity="0.32" />
            <circle r="8" fill="var(--color-system-red)" />
            {rushed && (
              <g
                fill="var(--color-system-red)"
                opacity="0.92"
                transform="translate(-9 -22)"
                filter="url(#crashPlusGlow)"
              >
                {/* Lightning bolt — telegraphs the Rush bust at the impact site. */}
                <path d="M 10 0 L 0 18 L 7 18 L 2 36 L 18 14 L 11 14 L 16 0 Z" />
              </g>
            )}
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
    <g filter="url(#crashPlusPlaneShadow)">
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
