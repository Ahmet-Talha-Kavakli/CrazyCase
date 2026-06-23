'use client';

import { History } from 'lucide-react';
import { formatUsd } from '@/lib/format';
import { cn } from '@crazycase/ui/lib/cn';
import type { LavaRoundStat } from '@/lib/lava-stats';
import { CELL_COLORS } from './lava-constants';

interface Props {
  rounds: LavaRoundStat[];
  lifetimeWageredCC: string;
  lifetimePayoutCC: string;
}

export function LavaBetHistory({ rounds, lifetimeWageredCC, lifetimePayoutCC }: Props) {
  const netLifetimeCC = BigInt(lifetimePayoutCC) - BigInt(lifetimeWageredCC);
  const isProfit = netLifetimeCC >= 0n;

  return (
    <div className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-primary)] shadow-sm">
      <div className="flex items-center justify-between border-b border-[var(--color-separator)] px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--color-label-primary)]">
          <History className="h-3.5 w-3.5 text-[var(--color-label-secondary)]" />
          Geçmiş bahislerin
        </div>
        <span
          className={cn(
            'rounded-full px-2.5 py-0.5 text-[11px] font-bold',
            isProfit
              ? 'bg-[var(--color-win-soft)] text-[var(--color-win)]'
              : 'bg-[var(--color-loss-soft)] text-[var(--color-loss)]',
          )}
        >
          {isProfit ? '+' : ''}
          {formatUsd(netLifetimeCC)}
        </span>
      </div>
      {rounds.length === 0 ? (
        <div className="px-4 py-5 text-center text-xs text-[var(--color-label-tertiary)]">
          Henüz oynanmış bahis yok
        </div>
      ) : (
        <ul className="flex max-h-56 flex-col divide-y divide-[var(--color-separator)] overflow-y-auto">
          {rounds.slice(0, 15).map((r) => {
            const bet = BigInt(r.betCC);
            const payout = BigInt(r.payoutCC);
            const net = payout - bet;
            const won = !r.busted && net > 0n;
            const cellColor =
              typeof r.firstPickIndex === 'number' && r.firstPickIndex >= 0 && r.firstPickIndex < 8
                ? CELL_COLORS[r.firstPickIndex]!.bg
                : '#9ca3af';
            return (
              <li
                key={`${r.roundId}-${r.endedAt}`}
                className="flex items-center gap-2.5 px-3 py-1.5"
              >
                <span
                  className="h-3 w-3 shrink-0 rounded-full ring-1 ring-black/10"
                  style={{ backgroundColor: cellColor }}
                  title="Seçtiğin kutu"
                />
                <span
                  className={cn(
                    'min-w-[44px] rounded-md px-1.5 py-0.5 text-center text-[11px] font-bold',
                    won
                      ? 'bg-[var(--color-win-soft)] text-[var(--color-win)]'
                      : 'bg-[var(--color-loss-soft)] text-[var(--color-loss)]',
                  )}
                >
                  {r.multiplier > 1 ? `${r.multiplier.toFixed(2)}×` : '—'}
                </span>
                <span className="flex-1 text-[11px] text-[var(--color-label-tertiary)]">
                  {formatUsd(bet)}
                </span>
                <span
                  className={cn(
                    'text-xs font-bold',
                    won ? 'text-[var(--color-win)]' : 'text-[var(--color-loss)]',
                  )}
                >
                  {won ? '+' : ''}
                  {formatUsd(net)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
