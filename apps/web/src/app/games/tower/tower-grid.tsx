'use client';

import { useMemo } from 'react';
import { Bomb, ChevronRight, Gem } from 'lucide-react';
import {
  TOWER_DIFFICULTY_CONFIG,
  towerMultiplierTable,
  type TowerDifficulty,
} from '@crazycase/game-tower';
import { cn } from '@crazycase/ui/lib/cn';

interface Props {
  difficulty: TowerDifficulty;
  /** Player's column picks per row, bottom-up. `revealed[r]` = picked column on row r. */
  revealed: number[];
  /** Per-row mine layout — only known after settle. */
  knownLayout: number[][] | null;
  /** True when the round just settled (animate full reveal). */
  showAllMines: boolean;
  /** True if the round busted. */
  busted: boolean;
  /** True if the player cashed out / topped out. */
  cashed: boolean;
  /** When true the current row is interactive. */
  interactive: boolean;
  onTileClick: (rowIndex: number, columnIndex: number) => void;
  /** Compact = used inside the round detail modal. */
  compact?: boolean;
}

/**
 * The tower visualisation.
 *
 *   - Row 0 (bottom) is at the bottom of the grid; the player climbs upward.
 *   - The current row is highlighted; rows below it are "cleared" and show the
 *     gem on the picked column; rows above it are dimmed previews.
 *   - On settle (bust or cashout) every row's mines/safe slots are revealed,
 *     with a stagger animation.
 *   - To the right of each row a multiplier badge shows what reaching THAT
 *     level pays.
 */
export function TowerGrid({
  difficulty,
  revealed,
  knownLayout,
  showAllMines,
  busted,
  cashed,
  interactive,
  onTileClick,
  compact = false,
}: Props) {
  const cfg = TOWER_DIFFICULTY_CONFIG[difficulty];
  const table = useMemo(() => towerMultiplierTable(difficulty), [difficulty]);
  // Current level = number of safe rows the player has cleared.
  const currentRow = busted ? revealed.length - 1 : revealed.length;
  const climbHeightPct = (() => {
    if (cfg.rows === 0) return 0;
    if (cashed) return 100;
    return Math.min(100, Math.max(0, (currentRow / cfg.rows) * 100));
  })();

  return (
    <div className={cn('relative w-full', compact ? '' : 'select-none')}>
      <div className="flex w-full">
        {/* Left rail: thermometer-style climb indicator */}
        {!compact && (
          <div className="relative mr-3 hidden w-1.5 shrink-0 sm:block">
            <div
              className="absolute inset-x-0 top-0 bottom-0 rounded-full"
              style={{ backgroundColor: 'var(--color-separator)' }}
            />
            <div
              className="absolute inset-x-0 bottom-0 rounded-full transition-[height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                height: `${climbHeightPct}%`,
                background: cashed
                  ? 'linear-gradient(180deg, var(--color-system-green), color-mix(in srgb, var(--color-system-green) 50%, var(--color-accent)))'
                  : busted
                    ? 'linear-gradient(180deg, var(--color-system-orange), var(--color-system-red))'
                    : 'linear-gradient(180deg, var(--color-accent), color-mix(in srgb, var(--color-accent) 50%, var(--color-system-green)))',
                boxShadow: '0 0 16px -2px var(--color-accent)',
              }}
            />
          </div>
        )}

        <div
          className={cn(
            'flex-1',
            compact ? 'space-y-1' : 'space-y-1.5 sm:space-y-2',
          )}
        >
          {/* Render rows TOP -> BOTTOM (row index counts down) so the bottom of
              the DOM is visually the bottom of the tower the player starts at. */}
          {Array.from({ length: cfg.rows }, (_, i) => cfg.rows - 1 - i).map((rowIndex) => {
            const isCurrent = !busted && !cashed && rowIndex === currentRow;
            const isCleared = rowIndex < currentRow;
            const isFuture = !cashed && !showAllMines && rowIndex > currentRow;
            const isBustedRow = busted && rowIndex === currentRow;
            const pickedColumn = revealed[rowIndex];

            return (
              <TowerRow
                key={rowIndex}
                rowIndex={rowIndex}
                cols={cfg.cols}
                mines={knownLayout?.[rowIndex] ?? null}
                pickedColumn={pickedColumn}
                state={
                  isBustedRow
                    ? 'busted'
                    : isCleared || (cashed && pickedColumn !== undefined)
                      ? 'cleared'
                      : isCurrent
                        ? 'current'
                        : isFuture
                          ? 'future'
                          : 'preview'
                }
                multiplier={table[rowIndex + 1] ?? 1}
                showAllMines={showAllMines}
                interactive={interactive && isCurrent}
                onTileClick={onTileClick}
                compact={compact}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

type RowState = 'current' | 'cleared' | 'future' | 'preview' | 'busted';

function TowerRow({
  rowIndex,
  cols,
  mines,
  pickedColumn,
  state,
  multiplier,
  showAllMines,
  interactive,
  onTileClick,
  compact,
}: {
  rowIndex: number;
  cols: number;
  mines: number[] | null;
  pickedColumn: number | undefined;
  state: RowState;
  multiplier: number;
  showAllMines: boolean;
  interactive: boolean;
  onTileClick: (rowIndex: number, columnIndex: number) => void;
  compact: boolean;
}) {
  // Reveal stagger keyed off rowIndex when showing the full layout.
  const stagger = showAllMines ? rowIndex * 40 : 0;
  const rowDim =
    state === 'future' ? 'opacity-50' : state === 'preview' ? 'opacity-70' : '';

  return (
    <div
      className={cn(
        'flex items-stretch gap-2',
        rowDim,
        'transition-opacity duration-300',
      )}
    >
      {/* Tile track */}
      <div
        className="grid flex-1 gap-1.5 sm:gap-2"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: cols }, (_, columnIndex) => {
          const isMine = mines?.includes(columnIndex) ?? false;
          const isPicked = pickedColumn === columnIndex;
          const visualState = computeTileState({
            rowState: state,
            showAllMines,
            isMine,
            isPicked,
          });
          return (
            <TowerTile
              key={columnIndex}
              rowIndex={rowIndex}
              columnIndex={columnIndex}
              state={visualState}
              interactive={interactive && visualState === 'hidden'}
              onClick={onTileClick}
              stagger={stagger}
              compact={compact}
            />
          );
        })}
      </div>

      {/* Per-row multiplier badge */}
      <RowBadge state={state} multiplier={multiplier} compact={compact} />
    </div>
  );
}

type TileVisualState =
  | 'hidden'
  | 'hidden-future'
  | 'safe-picked'
  | 'mine-picked'
  | 'mine-revealed'
  | 'safe-revealed';

function computeTileState(args: {
  rowState: RowState;
  showAllMines: boolean;
  isMine: boolean;
  isPicked: boolean;
}): TileVisualState {
  const { rowState, showAllMines, isMine, isPicked } = args;
  if (rowState === 'busted') {
    if (isMine && isPicked) return 'mine-picked';
    if (isMine) return 'mine-revealed';
    return 'safe-revealed';
  }
  if (rowState === 'cleared') {
    if (showAllMines) {
      if (isMine && isPicked) return 'mine-picked';
      if (isMine) return 'mine-revealed';
      if (isPicked) return 'safe-picked';
      return 'safe-revealed';
    }
    if (isPicked) return 'safe-picked';
    // Cleared rows: keep non-picked tiles hidden to preserve mystery (mines
    // only revealed on settle / showAllMines).
    return 'hidden-future';
  }
  if (rowState === 'current') return 'hidden';
  if (rowState === 'future') return 'hidden-future';
  if (rowState === 'preview') return 'hidden-future';
  return 'hidden-future';
}

function TowerTile({
  rowIndex,
  columnIndex,
  state,
  interactive,
  onClick,
  stagger,
  compact,
}: {
  rowIndex: number;
  columnIndex: number;
  state: TileVisualState;
  interactive: boolean;
  onClick: (rowIndex: number, columnIndex: number) => void;
  stagger: number;
  compact: boolean;
}) {
  const isRevealed =
    state === 'safe-picked' ||
    state === 'mine-picked' ||
    state === 'mine-revealed' ||
    state === 'safe-revealed';

  const accent =
    state === 'mine-picked' || state === 'mine-revealed'
      ? 'var(--color-system-red)'
      : state === 'safe-picked' || state === 'safe-revealed'
        ? 'var(--color-system-green)'
        : 'var(--color-accent)';

  // The "picked" tiles get the strongest treatment; ghost reveals are softer.
  const isGhost = state === 'mine-revealed' || state === 'safe-revealed';
  const ghostOpacity = isGhost ? 0.45 : 1;

  return (
    <button
      type="button"
      onClick={interactive ? () => onClick(rowIndex, columnIndex) : undefined}
      disabled={!interactive}
      aria-label={
        state === 'mine-picked' || state === 'mine-revealed'
          ? `Row ${rowIndex + 1} mine`
          : state === 'safe-picked' || state === 'safe-revealed'
            ? `Row ${rowIndex + 1} safe`
            : `Pick row ${rowIndex + 1} column ${columnIndex + 1}`
      }
      className={cn(
        'group relative flex items-center justify-center overflow-hidden border',
        'transition-[transform,box-shadow,background-color,border-color] duration-200 ease-[cubic-bezier(0.4,0,0.2,1)]',
        compact
          ? 'h-6 rounded-[--radius-sm]'
          : 'h-10 rounded-[--radius-md] sm:h-12',
        isRevealed
          ? 'border-transparent'
          : 'border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)]',
        interactive
          ? 'cursor-pointer hover:-translate-y-0.5 hover:border-[color:var(--color-accent)]/70 hover:bg-[color:var(--color-surface-secondary)] hover:shadow-[0_8px_24px_-12px_var(--color-accent)] active:translate-y-0'
          : 'cursor-default',
      )}
      style={{
        ...(isRevealed
          ? {
              backgroundColor: `color-mix(in srgb, ${accent} ${
                isGhost ? '10%' : '20%'
              }, var(--color-surface-tertiary))`,
              boxShadow: `inset 0 0 0 1px ${accent}${isGhost ? '40' : '88'}, 0 6px 24px -10px ${accent}66`,
              animation: `tower-pop 280ms ease-[cubic-bezier(0.34,1.56,0.64,1)] both`,
              animationDelay: `${stagger}ms`,
              opacity: ghostOpacity,
            }
          : {}),
        ...(state === 'mine-picked'
          ? { animation: `tower-shake 320ms ease-out both, tower-pop 280ms ease-out both` }
          : {}),
      }}
    >
      {/* Glossy + dot for hidden tiles */}
      {!isRevealed && (
        <>
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-60"
            style={{
              background:
                'radial-gradient(120% 80% at 50% 0%, color-mix(in srgb, var(--color-label-primary) 5%, transparent), transparent 60%)',
            }}
          />
          <span
            aria-hidden
            className={cn(
              'h-1.5 w-1.5 rounded-full opacity-30 transition-opacity duration-200',
              interactive && 'group-hover:opacity-80',
            )}
            style={{ backgroundColor: 'var(--color-label-tertiary)' }}
          />
        </>
      )}
      {(state === 'safe-picked' || state === 'safe-revealed') && (
        <Gem
          className={cn(compact ? 'h-3 w-3' : 'h-4 w-4 sm:h-5 sm:w-5')}
          aria-hidden
          style={{ color: 'var(--color-system-green)' }}
        />
      )}
      {(state === 'mine-picked' || state === 'mine-revealed') && (
        <Bomb
          className={cn(compact ? 'h-3 w-3' : 'h-4 w-4 sm:h-5 sm:w-5')}
          aria-hidden
          style={{ color: 'var(--color-system-red)' }}
        />
      )}
    </button>
  );
}

function RowBadge({
  state,
  multiplier,
  compact,
}: {
  state: RowState;
  multiplier: number;
  compact: boolean;
}) {
  const isCurrent = state === 'current';
  const isCleared = state === 'cleared';
  const isBusted = state === 'busted';

  const color = isBusted
    ? 'var(--color-system-red)'
    : isCleared
      ? 'var(--color-system-green)'
      : isCurrent
        ? 'var(--color-accent)'
        : 'var(--color-label-tertiary)';

  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-end gap-1 tabular-nums',
        compact ? 'w-12 text-[10px]' : 'w-16 text-[12px] sm:w-20 sm:text-[13px]',
        'font-semibold',
      )}
      style={{ color }}
    >
      {isCurrent && (
        <ChevronRight
          className={cn(compact ? 'h-3 w-3' : 'h-3.5 w-3.5')}
          aria-hidden
        />
      )}
      <span
        className={cn(
          'rounded-[--radius-sm] px-1.5 py-0.5 transition-colors',
          isCurrent ? 'animate-[tower-pulse-num_1.6s_ease-in-out_infinite]' : '',
        )}
        style={{
          backgroundColor: isCurrent
            ? `color-mix(in srgb, ${color} 18%, transparent)`
            : 'transparent',
          boxShadow: isCurrent ? `inset 0 0 0 1px ${color}55` : 'none',
        }}
      >
        {multiplier.toFixed(2)}×
      </span>
    </div>
  );
}
