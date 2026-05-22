'use client';

import { Check, X } from 'lucide-react';
import type { CoinflipSide } from '@crazycase/game-coinflip';
import { Avatar } from '@/components/ui/avatar';
import { formatCC } from '@/lib/format';
import { sideColor, sideLabel } from './side-tokens';

export interface HistoryStripItem {
  coinflipId: string;
  winnerSide: CoinflipSide;
  winnerUsername: string;
  winnerId: string;
  loserUsername: string;
  betCC: bigint;
  payoutCC: bigint;
  /** Did the current viewer win this round? */
  iWon: boolean | null;
  endedAt: number;
}

interface Props {
  rounds: HistoryStripItem[];
  onSelect?: (item: HistoryStripItem) => void;
}

export function HistoryStrip({ rounds, onSelect }: Props) {
  if (rounds.length === 0) {
    return (
      <div className="flex h-14 items-center justify-center px-2 text-[11px] uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        Henüz biten coinflip yok
      </div>
    );
  }
  return (
    <div className="flex h-14 items-center gap-1.5 overflow-x-auto pr-1" style={{ scrollbarWidth: 'none' }}>
      {rounds.map((r) => (
        <Pill key={r.coinflipId} item={r} onClick={onSelect !== undefined ? () => onSelect(r) : undefined} />
      ))}
    </div>
  );
}

function Pill({ item, onClick }: { item: HistoryStripItem; onClick?: () => void }) {
  const interactive = onClick !== undefined;
  const color = sideColor(item.winnerSide);
  const youPlayed = item.iWon !== null;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!interactive}
      className="group flex h-10 shrink-0 items-center gap-2 rounded-[--radius-sm] px-2 transition hover:scale-[1.03] disabled:hover:scale-100"
      style={{
        backgroundColor: `${color}1f`,
        boxShadow: `inset 0 0 0 1px ${color}33`,
      }}
      title={interactive ? 'PF doğrulamayı aç' : undefined}
    >
      <Avatar seed={item.winnerId} name={item.winnerUsername} size={22} />
      <div className="flex flex-col items-start leading-tight">
        <span className="text-[10px] font-semibold uppercase tracking-wider" style={{ color }}>
          {sideLabel(item.winnerSide)}
        </span>
        <span className="text-[11px] font-semibold tabular-nums text-[color:var(--color-label-primary)]">
          +{formatCC(item.payoutCC)} CC
        </span>
      </div>
      {youPlayed && (
        <span
          className="flex h-5 w-5 items-center justify-center rounded-full text-white"
          style={{
            backgroundColor: item.iWon
              ? 'var(--color-system-green)'
              : 'var(--color-system-red)',
          }}
        >
          {item.iWon ? <Check className="h-3 w-3" aria-hidden /> : <X className="h-3 w-3" aria-hidden />}
        </span>
      )}
    </button>
  );
}
