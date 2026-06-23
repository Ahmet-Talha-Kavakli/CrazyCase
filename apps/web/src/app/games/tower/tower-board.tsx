'use client';

import { TowerTile, type TileVisual } from './tower-tile';

interface Props {
  /** Total rows in the tower. */
  height: number;
  /** Tiles per row. */
  width: number;
  /** Per-row, per-column visual state. Rows ordered top → bottom for rendering. */
  visuals: TileVisual[][];
  /** Multiplier shown on the right side of each row. */
  rowMultipliers: number[];
  /** Index of the active row (the one accepting clicks), or -1 if none. */
  activeRow: number;
  onTileClick: (rowIndex: number, colIndex: number) => void;
  onTileHover?: () => void;
  shake?: boolean;
}

/**
 * Vertical tower board. Rows rendered top-to-bottom so the player visually
 * climbs upward as they progress. Each row shows its multiplier as a chip on
 * the right side. The active row glows.
 */
export function TowerBoard({
  height,
  width,
  visuals,
  rowMultipliers,
  activeRow,
  onTileClick,
  onTileHover,
  shake,
}: Props) {
  return (
    <div className="tower-board" data-shake={shake ? 'true' : 'false'}>
      {Array.from({ length: height }, (_, displayIdx) => {
        // displayIdx 0 = top of the board, displayIdx height-1 = bottom.
        // The player climbs from bottom (row 0) up, so logical row = height-1-displayIdx.
        const rowIdx = height - 1 - displayIdx;
        const rowVisuals = visuals[rowIdx] ?? [];
        const rowMult = rowMultipliers[rowIdx] ?? 1;
        const isActive = rowIdx === activeRow;
        return (
          <div
            key={rowIdx}
            className="tower-row"
            data-active={isActive ? 'true' : 'false'}
            style={{
              gridTemplateColumns: `repeat(${width}, 1fr)`,
            }}
          >
            {Array.from({ length: width }, (_, colIdx) => (
              <TowerTile
                key={colIdx}
                rowIndex={rowIdx}
                colIndex={colIdx}
                visual={rowVisuals[colIdx] ?? 'closed'}
                active={isActive}
                onClick={(c) => onTileClick(rowIdx, c)}
                onHover={onTileHover}
              />
            ))}
            <span className="tower-row__mult" data-active={isActive ? 'true' : 'false'}>
              {rowMult.toFixed(2)}×
            </span>
          </div>
        );
      })}
    </div>
  );
}
