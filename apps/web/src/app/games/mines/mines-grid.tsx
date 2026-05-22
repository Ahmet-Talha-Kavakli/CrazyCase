'use client';

import { useMemo } from 'react';
import { MinesTile, type TileState } from './mines-tile';

interface Props {
  /** 25 tiles. */
  revealed: number[];
  /** Mines, only known to the client AFTER bust/cashout. */
  knownMines: number[] | null;
  /** Tile the player just clicked that triggered a bust (highlighted differently). */
  bustedTile: number | null;
  /** When true the grid is interactive (round running, no settle yet). */
  interactive: boolean;
  /** When true the round just settled and we want full reveal animation. */
  showAllMines: boolean;
  onTileClick: (index: number) => void;
}

const GRID_SIZE = 25;

export function MinesGrid({
  revealed,
  knownMines,
  bustedTile,
  interactive,
  showAllMines,
  onTileClick,
}: Props) {
  const revealedSet = useMemo(() => new Set(revealed), [revealed]);
  const minesSet = useMemo(() => (knownMines === null ? null : new Set(knownMines)), [knownMines]);
  const revealStepMap = useMemo(() => {
    const m = new Map<number, number>();
    revealed.forEach((tile, i) => m.set(tile, i));
    return m;
  }, [revealed]);

  return (
    <div
      className="grid w-full gap-1.5 sm:gap-2"
      style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }}
    >
      {Array.from({ length: GRID_SIZE }, (_, i) => {
        const state = computeState({
          index: i,
          revealedSet,
          minesSet,
          bustedTile,
          interactive,
          showAllMines,
        });
        const revealStep = revealStepMap.get(i) ?? (showAllMines && minesSet?.has(i) ? revealed.length : 0);
        return (
          <MinesTile
            key={i}
            index={i}
            state={state}
            revealStep={revealStep}
            onClick={state === 'hidden' ? onTileClick : undefined}
          />
        );
      })}
    </div>
  );
}

function computeState(args: {
  index: number;
  revealedSet: Set<number>;
  minesSet: Set<number> | null;
  bustedTile: number | null;
  interactive: boolean;
  showAllMines: boolean;
}): TileState {
  const { index, revealedSet, minesSet, bustedTile, interactive, showAllMines } = args;
  const revealed = revealedSet.has(index);
  const isMine = minesSet?.has(index) ?? false;

  if (revealed && isMine) {
    return index === bustedTile ? 'mine' : 'mine-ghost';
  }
  if (revealed) return 'safe';
  if (showAllMines && isMine) return 'mine-ghost';
  if (showAllMines && !isMine) return 'safe-ghost';
  return interactive ? 'hidden' : 'hidden-disabled';
}
