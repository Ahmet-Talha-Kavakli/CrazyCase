'use client';

import { MinesTile, type TileVisual } from './mines-tile';

interface Props {
  /** Grid dimension (n×n). */
  gridSize: number;
  /** Tile-index → visual state mapping for all gridSize² tiles. */
  visuals: TileVisual[];
  /** True while the round can accept clicks. */
  interactive: boolean;
  onTileClick: (index: number) => void;
  onTileHover?: (index: number) => void;
  /** Optional per-tile reveal delays (ms). Stagger from the bust epicentre. */
  revealDelays?: number[];
  shake?: boolean;
}

/**
 * Responsive grid: the wrapper takes the full available width (capped at
 * `--mines-board-max`), the grid is a square via aspect-ratio, and each tile
 * fills its cell via `1fr`. No JS measurement needed.
 */
export function MinesGrid({
  gridSize,
  visuals,
  interactive,
  onTileClick,
  onTileHover,
  revealDelays,
  shake,
}: Props) {
  return (
    <div className="mines-grid-wrap" data-shake={shake ? 'true' : 'false'}>
      <div
        className="mines-grid"
        style={{
          gridTemplateColumns: `repeat(${gridSize}, 1fr)`,
          gridTemplateRows: `repeat(${gridSize}, 1fr)`,
        }}
      >
        {visuals.map((visual, i) => (
          <MinesTile
            key={i}
            index={i}
            visual={visual}
            disabled={!interactive}
            onClick={onTileClick}
            onHover={onTileHover}
            revealDelayMs={revealDelays?.[i]}
          />
        ))}
      </div>
    </div>
  );
}
