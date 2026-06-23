'use client';

import type { ReactNode } from 'react';
import type { SkinRarity } from '@/lib/case-opening';
import { RARITY_COLOR, RARITY_GLOW_RGB } from '@/app/games/case-opening/rarity';

interface Props {
  rarity: SkinRarity | string;
  children: ReactNode;
  /** Glow intensity 0..1. Default 0.6. */
  intensity?: number;
  /** Whether to pulse (subtle breathing). Default false. */
  pulse?: boolean;
  className?: string;
}

/**
 * Ambient glow halo tinted by skin rarity. Wraps any element (typically a
 * skin tile) and adds a radial backdrop + matching outline shadow.
 *
 * `pulse` enables a slow ~3s breathing animation — used on the currently
 * winning tile or featured drop.
 */
export function RarityGlow({ rarity, children, intensity = 0.6, pulse, className }: Props) {
  const r = (rarity as SkinRarity) in RARITY_GLOW_RGB
    ? (rarity as SkinRarity)
    : 'consumer';
  const rgb = RARITY_GLOW_RGB[r];
  const color = RARITY_COLOR[r];

  return (
    <div className={`relative ${className ?? ''}`}>
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(ellipse 75% 65% at 50% 50%, rgba(${rgb}, ${intensity * 0.45}) 0%, transparent 70%)`,
          animation: pulse ? 'cc-rarity-breathe 3s ease-in-out infinite' : undefined,
        }}
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-0 rounded-[inherit]"
        style={{
          boxShadow: `0 0 0 1px rgba(${rgb}, ${intensity * 0.45}), 0 8px 24px rgba(${rgb}, ${intensity * 0.30})`,
        }}
        aria-hidden
      />
      <div className="relative" style={{ color }}>
        {children}
      </div>
      <style jsx>{`
        @keyframes cc-rarity-breathe {
          0%, 100% { opacity: 0.55; transform: scale(1); }
          50%      { opacity: 1;    transform: scale(1.04); }
        }
      `}</style>
    </div>
  );
}
