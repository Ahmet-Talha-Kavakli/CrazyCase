'use client';

import { memo } from 'react';
import Image from 'next/image';

export type TileVisual = 'closed' | 'safe' | 'trap' | 'idle' | 'cleared';

interface Props {
  rowIndex: number;
  colIndex: number;
  visual: TileVisual;
  active: boolean;
  onClick: (col: number) => void;
  onHover?: () => void;
}

function TowerTileImpl({ rowIndex, colIndex, visual, active, onClick, onHover }: Props) {
  const clickable = active && (visual === 'closed' || visual === 'idle');
  return (
    <button
      type="button"
      aria-label={`Row ${rowIndex} column ${colIndex}`}
      data-visual={visual}
      data-active={active ? 'true' : 'false'}
      disabled={!clickable}
      onClick={() => clickable && onClick(colIndex)}
      onMouseEnter={() => clickable && onHover?.()}
      className="tower-tile"
    >
      {visual === 'safe' && (
        <Image
          src="/scenes/tower-tile-safe.png"
          alt=""
          width={384}
          height={384}
          className="tower-tile__art tower-tile__art--reveal"
          unoptimized
        />
      )}
      {visual === 'trap' && (
        <Image
          src="/scenes/tower-tile-trap.png"
          alt=""
          width={384}
          height={384}
          className="tower-tile__art tower-tile__art--reveal"
          unoptimized
        />
      )}
      {(visual === 'closed' || visual === 'idle' || visual === 'cleared') && (
        <Image
          src="/games/tower/tile-closed.png"
          alt=""
          width={192}
          height={192}
          className="tower-tile__art tower-tile__art--closed"
          unoptimized
          priority={rowIndex < 3}
        />
      )}
    </button>
  );
}

export const TowerTile = memo(TowerTileImpl);
