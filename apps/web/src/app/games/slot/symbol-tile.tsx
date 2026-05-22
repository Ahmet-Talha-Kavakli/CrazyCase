'use client';

import { Cherry, Crown, Diamond, Flame, Gem, Heart, Sparkles, Star } from 'lucide-react';
import type { SlotSymbol } from '@crazycase/game-slot';
import { cn } from '@crazycase/ui/lib/cn';

/**
 * Single grid cell on the slot face.
 *
 * Each `SlotSymbol` ships with a fixed visual identity — a top/bottom
 * gradient and a lucide icon — so the same symbol always reads the same way
 * across the grid, the win panel, the history strip, and the round-detail
 * modal. The colour grammar mirrors symbol rarity (common → mid → rare) by
 * temperature and saturation:
 *
 *   - common (red, blue, green): primary fruit-machine colours, mid-saturation
 *   - mid (yellow, purple, pink): brighter, more saturated
 *   - rare (star, crown):        gold / platinum metallics
 *
 * `winning` lifts the tile with a glow ring + pulse animation. `dimmed` is
 * applied to non-winning cells on a settled grid so the wins read as the
 * hero of the spin without us hiding the other cells.
 */
export const SYMBOL_THEME: Readonly<
  Record<
    SlotSymbol,
    { from: string; to: string; ring: string; glow: string; icon: typeof Gem; rarity: 'common' | 'mid' | 'rare' }
  >
> = {
  red: {
    from: '#ff5b5b',
    to: '#b1212c',
    ring: '#ff8b8b',
    glow: '#ff5b5b',
    icon: Cherry,
    rarity: 'common',
  },
  blue: {
    from: '#4fb6ff',
    to: '#1c5cd6',
    ring: '#8fd2ff',
    glow: '#4fb6ff',
    icon: Diamond,
    rarity: 'common',
  },
  green: {
    from: '#56dca2',
    to: '#0f8a55',
    ring: '#9ff0c2',
    glow: '#56dca2',
    icon: Gem,
    rarity: 'common',
  },
  yellow: {
    from: '#ffd24a',
    to: '#b6791b',
    ring: '#ffe79a',
    glow: '#ffd24a',
    icon: Flame,
    rarity: 'mid',
  },
  purple: {
    from: '#b88bff',
    to: '#5e2bb8',
    ring: '#d8b8ff',
    glow: '#b88bff',
    icon: Heart,
    rarity: 'mid',
  },
  pink: {
    from: '#ff8acf',
    to: '#c7349a',
    ring: '#ffc1e4',
    glow: '#ff8acf',
    icon: Sparkles,
    rarity: 'mid',
  },
  star: {
    from: '#fff1a0',
    to: '#caa20a',
    ring: '#fff6c4',
    glow: '#ffd84a',
    icon: Star,
    rarity: 'rare',
  },
  crown: {
    from: '#fff7d2',
    to: '#b18215',
    ring: '#fff1a0',
    glow: '#ffd84a',
    icon: Crown,
    rarity: 'rare',
  },
};

export const SYMBOL_LABEL: Readonly<Record<SlotSymbol, string>> = {
  red: 'Kiraz',
  blue: 'Elmas',
  green: 'Zümrüt',
  yellow: 'Alev',
  purple: 'Mor',
  pink: 'Pembe',
  star: 'Yıldız',
  crown: 'Taç',
};

interface SymbolTileProps {
  symbol: SlotSymbol;
  /** Tile is in a winning group — pulse + ring. */
  winning?: boolean;
  /** Dim non-winning cells while celebrating a win. */
  dimmed?: boolean;
  /** Smaller variant for legend / win panel. */
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP: Record<NonNullable<SymbolTileProps['size']>, { box: string; icon: string }> = {
  sm: { box: 'h-10 w-10 rounded-md', icon: 'h-5 w-5' },
  md: { box: 'h-full w-full rounded-lg', icon: 'h-7 w-7 sm:h-9 sm:w-9' },
  lg: { box: 'h-full w-full rounded-xl', icon: 'h-12 w-12' },
};

export function SymbolTile({ symbol, winning = false, dimmed = false, size = 'md', className }: SymbolTileProps) {
  const theme = SYMBOL_THEME[symbol];
  const Icon = theme.icon;
  const sz = SIZE_MAP[size];

  return (
    <div
      className={cn(
        'relative flex items-center justify-center overflow-hidden border transition-all duration-200',
        sz.box,
        winning ? 'scale-[1.02]' : '',
        dimmed ? 'opacity-55' : 'opacity-100',
        className,
      )}
      style={{
        backgroundImage: `linear-gradient(160deg, ${theme.from} 0%, ${theme.to} 100%)`,
        borderColor: winning ? theme.ring : 'rgba(255,255,255,0.12)',
        boxShadow: winning
          ? `0 0 0 1.5px ${theme.ring}, 0 0 24px 2px ${theme.glow}aa, inset 0 1px 0 0 rgba(255,255,255,0.35)`
          : 'inset 0 1px 0 0 rgba(255,255,255,0.18), inset 0 -8px 14px rgba(0,0,0,0.18)',
        animation: winning ? 'slot-win-pulse 1100ms ease-in-out infinite' : undefined,
      }}
      aria-label={SYMBOL_LABEL[symbol]}
    >
      {/* Glossy highlight on top half */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2"
        style={{
          background:
            'linear-gradient(180deg, rgba(255,255,255,0.32) 0%, rgba(255,255,255,0) 100%)',
        }}
      />
      <Icon
        className={cn('relative drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]', sz.icon)}
        style={{ color: 'white' }}
        aria-hidden
      />
      <style>{`
        @keyframes slot-win-pulse {
          0%   { transform: scale(1.0); }
          50%  { transform: scale(1.06); }
          100% { transform: scale(1.0); }
        }
      `}</style>
    </div>
  );
}
