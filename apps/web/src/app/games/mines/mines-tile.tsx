'use client';

import { memo } from 'react';
import Image from 'next/image';

export type TileVisual =
  | 'closed'
  | 'safe'
  | 'safe-fresh'
  | 'mine-hit'
  | 'mine-hidden'
  | 'safe-unrevealed';

interface Props {
  index: number;
  visual: TileVisual;
  disabled: boolean;
  onClick: (index: number) => void;
  onHover?: (index: number) => void;
  revealDelayMs?: number;
}

/** Single mines tile. Uses pre-rendered Fal.ai PNGs for the three art states. */
function MinesTileImpl({ index, visual, disabled, onClick, onHover, revealDelayMs }: Props) {
  const clickable = !disabled && visual === 'closed';
  return (
    <button
      type="button"
      aria-label={`Tile ${index}`}
      data-visual={visual}
      disabled={!clickable}
      onClick={() => clickable && onClick(index)}
      onMouseEnter={() => clickable && onHover?.(index)}
      className="mines-tile"
      style={
        revealDelayMs !== undefined
          ? ({ '--mines-reveal-delay': `${revealDelayMs}ms` } as React.CSSProperties)
          : undefined
      }
    >
      {/* Closed/safe-unrevealed tile artık tamamen CSS ile çiziliyor —
          PNG kullanılmıyor. Bkz. .mines-tile[data-visual='closed']::after */}
      {(visual === 'safe' || visual === 'safe-fresh') && (
        <Image
          src="/games/mines/tile-gold.png"
          alt=""
          width={512}
          height={512}
          className="mines-tile__art mines-tile__art--reveal"
          unoptimized
        />
      )}
      {(visual === 'mine-hit' || visual === 'mine-hidden') && (
        <Image
          src="/games/mines/tile-c4.png"
          alt=""
          width={512}
          height={512}
          className="mines-tile__art mines-tile__art--reveal"
          unoptimized
        />
      )}
    </button>
  );
}

export const MinesTile = memo(MinesTileImpl);
