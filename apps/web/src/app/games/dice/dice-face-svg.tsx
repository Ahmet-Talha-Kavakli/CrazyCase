'use client';

import { memo } from 'react';

interface Props {
  /** 1..6 */
  value: number;
  /** Pip color. Default beyaz. */
  pipColor?: string;
  /** Face background gradient color (light/dark). Default obsidian. */
  bg?: 'obsidian' | 'emerald';
  /** Inline size, default 100% — parent boyutuna sığar. */
}

/**
 * Standart 6-sided dice face. Geometrik SVG ile sıfırdan: pipler tam
 * yerlerinde, tek face, neon yok. Cube içinde overlap eden Fal.ai görselleri
 * yerine bunu kullanıyoruz.
 *
 * Pip coordinates (3x3 grid içinde, 100 unit viewBox):
 *   tl(25,25)  tc(50,25)  tr(75,25)
 *   ml(25,50)  c(50,50)   mr(75,50)
 *   bl(25,75)  bc(50,75)  br(75,75)
 */
const PIPS: Record<number, ReadonlyArray<readonly [number, number]>> = {
  1: [[50, 50]],
  2: [[25, 25], [75, 75]],
  3: [[25, 25], [50, 50], [75, 75]],
  4: [[25, 25], [75, 25], [25, 75], [75, 75]],
  5: [[25, 25], [75, 25], [50, 50], [25, 75], [75, 75]],
  6: [[25, 25], [75, 25], [25, 50], [75, 50], [25, 75], [75, 75]],
};

function DiceFaceSvgImpl({ value, pipColor = '#f8fafc', bg = 'obsidian' }: Props) {
  const safe = Math.max(1, Math.min(6, Math.round(value)));
  const pips = PIPS[safe] ?? PIPS[1]!;

  const id = `dice-${safe}-${bg}`;
  const fillFrom = bg === 'emerald' ? '#0d3b2d' : '#1a1f29';
  const fillTo = bg === 'emerald' ? '#072018' : '#0c0f15';
  const stroke = bg === 'emerald' ? 'rgba(16,185,129,0.35)' : 'rgba(255,255,255,0.06)';

  return (
    <svg
      viewBox="0 0 100 100"
      width="100%"
      height="100%"
      aria-label={`Dice face ${safe}`}
    >
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={fillFrom} />
          <stop offset="100%" stopColor={fillTo} />
        </linearGradient>
        <radialGradient id={`${id}-pip`} cx="0.35" cy="0.30" r="0.85">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor={pipColor} />
          <stop offset="100%" stopColor="#94a3b8" />
        </radialGradient>
      </defs>
      <rect
        x="2" y="2" width="96" height="96" rx="18" ry="18"
        fill={`url(#${id}-bg)`}
        stroke={stroke}
        strokeWidth="0.8"
      />
      {/* Hafif iç highlight — gerçek dice'a benzesin */}
      <rect
        x="4" y="4" width="92" height="40" rx="16" ry="16"
        fill="rgba(255,255,255,0.04)"
        pointerEvents="none"
      />
      {pips.map(([cx, cy], i) => (
        <g key={i}>
          {/* drop shadow */}
          <circle cx={cx} cy={cy + 0.8} r="7.5" fill="rgba(0,0,0,0.5)" />
          {/* pip body */}
          <circle cx={cx} cy={cy} r="7.5" fill={`url(#${id}-pip)`} />
        </g>
      ))}
    </svg>
  );
}

export const DiceFaceSvg = memo(DiceFaceSvgImpl);
