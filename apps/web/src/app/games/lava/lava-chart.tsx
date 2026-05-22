'use client';

import { useMemo } from 'react';
import { potatoHeatAt } from '@crazycase/game-lava';

interface Props {
  /** Seconds since round start. 0 when idle/betting. */
  elapsedSec: number;
  /** Current visible multiplier (potato heat). */
  multiplier: number;
  /** 'idle' | 'running' | 'crashed' */
  phase: 'idle' | 'running' | 'crashed';
  /** Crash point — only set when phase === 'crashed'. */
  crashPoint: number | null;
  /** Optional auto-cashout target to render as a guideline. */
  autoCashout: number | null;
}

// Logical-space pixels per unit. The potato moves at a steady X velocity; Y is
// log-scaled so growth above 10× still fits in the same screen budget.
const PX_PER_SECOND = 110;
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

// Camera targets — potato stays at these fractions of the visible plot.
const CAMERA_X_TARGET = 0.55;
const CAMERA_Y_TARGET = 0.42;

// Fire/smoke trail behind the potato.
const TRAIL_COUNT = 14;
const TRAIL_STEP = 0.1;

function potatoPosition(elapsed: number, mult: number): { x: number; y: number } {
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

/** Heat intensity 0–1 derived from multiplier on a soft log curve. */
function heatIntensity(mult: number): number {
  if (mult <= 1) return 0;
  // 1.00× → 0, 2× → ~0.39, 5× → ~0.81, 10× → 1 (clamped).
  return Math.min(1, Math.log(mult) / Math.log(10));
}

export function LavaChart({ elapsedSec, multiplier, phase, crashPoint, autoCashout }: Props) {
  const view = useMemo(() => {
    const plane = potatoPosition(elapsedSec, multiplier);
    const cam = cameraOrigin(plane);

    const points: Array<{ sx: number; sy: number }> = [];
    for (let i = 0; i <= CURVE_SAMPLES; i++) {
      const t = (elapsedSec * i) / CURVE_SAMPLES;
      const m = potatoHeatAt(t);
      const screen = logicalToScreen(potatoPosition(t, m), cam);
      points.push(screen);
    }

    const potatoScreen = logicalToScreen(plane, cam);
    let rotation = -28;
    if (points.length >= 2) {
      const a = points[points.length - 2]!;
      const b = points[points.length - 1]!;
      rotation = (Math.atan2(b.sy - a.sy, b.sx - a.sx) * 180) / Math.PI;
    }

    // Fire/smoke particles trailing behind the potato.
    const trail: Array<{ sx: number; sy: number; r: number; opacity: number; hue: number }> = [];
    for (let i = 1; i <= TRAIL_COUNT; i++) {
      const t = Math.max(0, elapsedSec - i * TRAIL_STEP);
      if (elapsedSec - t < 0.01) continue;
      const m = potatoHeatAt(t);
      const screen = logicalToScreen(potatoPosition(t, m), cam);
      const ratio = i / TRAIL_COUNT;
      const r = Math.max(2.5, 14 * (1 - ratio));
      const opacity = Math.max(0, 0.7 * (1 - ratio));
      // Hue shifts from orange/red near the potato toward grey smoke at the tail.
      const hue = 18 + ratio * 14;
      trail.push({ sx: screen.sx, sy: screen.sy, r, opacity, hue });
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

    return { path, fill, potatoScreen, rotation, trail, xTicks, guides, autoCashoutSy };
  }, [elapsedSec, multiplier, autoCashout]);

  const intensity = heatIntensity(multiplier);
  const strokeColor =
    phase === 'crashed'
      ? 'var(--color-system-red)'
      : phase === 'running'
        ? 'var(--color-system-orange)'
        : 'var(--color-label-tertiary)';

  const showPotato = phase === 'running' && elapsedSec > 0;
  const showBoom = phase === 'crashed' && crashPoint !== null;

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      preserveAspectRatio="none"
      className="absolute inset-0 h-full w-full"
      aria-hidden
    >
      <defs>
        <linearGradient id="lavaFillGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.45" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
        </linearGradient>
        <linearGradient id="lavaSkyGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ff7a18" stopOpacity={0.04 + intensity * 0.18} />
          <stop offset="60%" stopColor="#ff3b30" stopOpacity={0.02 + intensity * 0.1} />
          <stop offset="100%" stopColor="#ff3b30" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="lavaFlameGradient" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#fff5b0" stopOpacity="0.95" />
          <stop offset="35%" stopColor="#ffb13d" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#ff3b30" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="lavaPotatoGlow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#ffd16b" stopOpacity={0.45 + intensity * 0.4} />
          <stop offset="100%" stopColor="#ff3b30" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="lavaPotatoBody" cx="0.42" cy="0.4" r="0.6">
          <stop offset="0%" stopColor={`hsl(${36 - intensity * 26} 78% ${68 - intensity * 22}%)`} />
          <stop offset="65%" stopColor={`hsl(${28 - intensity * 22} 72% ${48 - intensity * 18}%)`} />
          <stop offset="100%" stopColor={`hsl(${18 - intensity * 14} 70% ${30 - intensity * 12}%)`} />
        </radialGradient>
        <radialGradient id="lavaCrackGlow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#fff5b0" stopOpacity="1" />
          <stop offset="60%" stopColor="#ffb13d" stopOpacity="0.6" />
          <stop offset="100%" stopColor="#ff3b30" stopOpacity="0" />
        </radialGradient>
        <filter id="lavaGlow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="trailBlur" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.5" />
        </filter>
        <filter id="potatoShadow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feOffset in="blur" dx="0" dy="3" result="offset" />
          <feMerge>
            <feMergeNode in="offset" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <clipPath id="lavaPlot">
          <rect x={PAD_LEFT} y={PAD_TOP} width={PLOT_W} height={PLOT_H} />
        </clipPath>
      </defs>

      <rect x={PAD_LEFT} y={PAD_TOP} width={PLOT_W} height={PLOT_H} fill="url(#lavaSkyGradient)" />

      <g clipPath="url(#lavaPlot)">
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
            <path d={view.fill} fill="url(#lavaFillGradient)" />
            <path
              d={view.path}
              fill="none"
              stroke={strokeColor}
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              filter="url(#lavaGlow)"
            />
          </>
        )}

        {phase === 'running' && view.trail.length > 0 && (
          <g filter="url(#trailBlur)">
            {view.trail.map((t, i) => (
              <circle
                key={`trail-${i}`}
                cx={t.sx}
                cy={t.sy}
                r={t.r}
                fill="url(#lavaFlameGradient)"
                opacity={t.opacity}
              />
            ))}
          </g>
        )}

        {showPotato && (
          <g
            transform={`translate(${view.potatoScreen.sx} ${view.potatoScreen.sy}) rotate(${view.rotation})`}
            style={{ animation: 'lava-potato-bob 0.9s ease-in-out infinite' }}
          >
            <Potato intensity={intensity} />
          </g>
        )}

        {showBoom && (
          <g transform={`translate(${view.potatoScreen.sx} ${view.potatoScreen.sy})`}>
            {/* Outer shockwave ring */}
            <circle r="20" fill="none" stroke="var(--color-system-orange)" strokeWidth="3" opacity="0.7">
              <animate attributeName="r" from="14" to="120" dur="0.9s" fill="freeze" />
              <animate attributeName="opacity" from="0.7" to="0" dur="0.9s" fill="freeze" />
              <animate attributeName="stroke-width" from="3" to="0.5" dur="0.9s" fill="freeze" />
            </circle>
            {/* Mid blast */}
            <circle r="40" fill="var(--color-system-red)" opacity="0.15">
              <animate attributeName="r" from="16" to="70" dur="0.55s" fill="freeze" />
              <animate attributeName="opacity" from="0.45" to="0" dur="0.55s" fill="freeze" />
            </circle>
            {/* Core flash */}
            <circle r="24" fill="#ffd16b" opacity="0.85">
              <animate attributeName="r" from="6" to="34" dur="0.35s" fill="freeze" />
              <animate attributeName="opacity" from="1" to="0" dur="0.55s" fill="freeze" />
            </circle>
            {/* Hot core */}
            <circle r="10" fill="var(--color-system-red)" />
            {/* Debris shards */}
            {Array.from({ length: 8 }).map((_, i) => {
              const angle = (i / 8) * Math.PI * 2;
              const dx = Math.cos(angle) * 60;
              const dy = Math.sin(angle) * 60;
              return (
                <g key={`shard-${i}`}>
                  <circle r="3" fill="#8b4513">
                    <animate
                      attributeName="cx"
                      from="0"
                      to={dx.toFixed(1)}
                      dur="0.7s"
                      fill="freeze"
                    />
                    <animate
                      attributeName="cy"
                      from="0"
                      to={dy.toFixed(1)}
                      dur="0.7s"
                      fill="freeze"
                    />
                    <animate attributeName="opacity" from="1" to="0" dur="0.7s" fill="freeze" />
                    <animate attributeName="r" from="3" to="0.5" dur="0.7s" fill="freeze" />
                  </circle>
                </g>
              );
            })}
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

      <line x1={PAD_LEFT} x2={PAD_LEFT} y1={PAD_TOP} y2={PAD_TOP + PLOT_H} stroke="var(--color-separator)" strokeWidth="0.5" opacity="0.6" />
      <line x1={PAD_LEFT} x2={VIEW_W - PAD_RIGHT} y1={PAD_TOP + PLOT_H} y2={PAD_TOP + PLOT_H} stroke="var(--color-separator)" strokeWidth="0.5" opacity="0.6" />

      <style>{`
        @keyframes lava-potato-bob {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-2px); }
        }
      `}</style>
    </svg>
  );
}

/**
 * Stylised potato — oval body with glowing fracture cracks whose intensity
 * scales with the current heat. At low heat the cracks are faint; at high heat
 * they glow bright yellow/white and the body darkens toward charcoal.
 */
function Potato({ intensity }: { intensity: number }) {
  const crackOpacity = 0.25 + intensity * 0.75;
  const crackGlow = 1 + intensity * 4;
  const auraR = 28 + intensity * 14;

  return (
    <g filter="url(#potatoShadow)">
      {/* Heat aura */}
      <circle r={auraR} fill="url(#lavaPotatoGlow)" />

      {/* Potato body — slightly squashed oval (long axis along flight path) */}
      <ellipse cx="0" cy="0" rx="22" ry="16" fill="url(#lavaPotatoBody)" />

      {/* Subtle highlight */}
      <ellipse cx="-6" cy="-6" rx="7" ry="4" fill="#fff5d6" opacity={0.35 - intensity * 0.2} />

      {/* Glowing cracks — branching pattern that intensifies with heat */}
      <g
        stroke="url(#lavaCrackGlow)"
        strokeWidth={crackGlow}
        strokeLinecap="round"
        fill="none"
        opacity={crackOpacity}
      >
        <path d="M -14 -2 L -6 0 L -2 -5 L 4 -2 L 10 -6 L 16 -3" />
        <path d="M -6 0 L -8 6 L -3 9" />
        <path d="M 4 -2 L 6 5 L 12 7" />
        <path d="M -2 -5 L 0 -10" />
      </g>

      {/* Bright crack cores at high heat */}
      {intensity > 0.35 && (
        <g
          stroke="#fff5b0"
          strokeWidth={Math.max(0.6, crackGlow * 0.4)}
          strokeLinecap="round"
          fill="none"
          opacity={Math.min(1, (intensity - 0.35) * 1.6)}
        >
          <path d="M -14 -2 L -6 0 L -2 -5 L 4 -2 L 10 -6 L 16 -3" />
          <path d="M -6 0 L -8 6 L -3 9" />
        </g>
      )}

      {/* Smoke wisp coming off the top — only visible at higher heat */}
      {intensity > 0.45 && (
        <g opacity={Math.min(0.8, (intensity - 0.45) * 1.6)}>
          <circle cx="-2" cy="-18" r="4" fill="#5e5e5e" opacity="0.35">
            <animate attributeName="cy" from="-14" to="-26" dur="0.9s" repeatCount="indefinite" />
            <animate attributeName="opacity" from="0.4" to="0" dur="0.9s" repeatCount="indefinite" />
          </circle>
          <circle cx="2" cy="-22" r="3" fill="#7a7a7a" opacity="0.3">
            <animate attributeName="cy" from="-18" to="-30" dur="1.1s" repeatCount="indefinite" />
            <animate attributeName="opacity" from="0.35" to="0" dur="1.1s" repeatCount="indefinite" />
          </circle>
        </g>
      )}
    </g>
  );
}
