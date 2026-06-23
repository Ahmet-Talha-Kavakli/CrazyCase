'use client';

import { CELL_COLORS } from './lava-constants';

interface HistoryRound {
  roundId: number;
  layout: { lavaCells: number[]; lavaCount: number };
}

interface Props {
  history: HistoryRound[];
}

/**
 * Compact horizontal strip of past round outcomes. Each past round shows only
 * the cells that exploded (lava), using their cell colour. The lava count
 * is shown beneath as a plain number.
 */
export function LavaHistory({ history }: Props) {
  const validRounds = history.filter(
    (r) => r.layout && Array.isArray(r.layout.lavaCells) && r.layout.lavaCells.length > 0,
  );

  if (validRounds.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-surface-primary)] px-4 py-3 text-center text-xs text-[var(--color-label-tertiary)]">
        Geçmiş round yok — ilk bahsi sen koy
      </div>
    );
  }

  return (
    <div className="flex max-w-full gap-3 overflow-x-auto rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-primary)] px-3 py-2 [&::-webkit-scrollbar]:hidden">
      {validRounds.map((round) => (
        <div
          key={round.roundId}
          className="flex shrink-0 flex-col items-center gap-1"
          title={`Round #${round.roundId}`}
        >
          <div className="flex h-3 items-center gap-0.5">
            {round.layout.lavaCells.map((idx) => (
              <span
                key={idx}
                className="block h-3 w-3 rounded-full"
                style={{
                  backgroundColor: CELL_COLORS[idx]!.bg,
                  boxShadow: `0 1px 3px ${CELL_COLORS[idx]!.glow}`,
                }}
              />
            ))}
          </div>
          <span className="text-[10px] font-semibold text-[var(--color-label-tertiary)]">
            {round.layout.lavaCount}
          </span>
        </div>
      ))}
    </div>
  );
}
