'use client';

import { useMemo } from 'react';
import { cn } from '@crazycase/ui/lib/cn';
import type { RouletteColor } from '@crazycase/game-roulette';
import { formatCC } from '@/lib/format';

export interface LiveBettorBet {
  color: RouletteColor;
  betCC: string;
  payoutCC: string;
  mode: 'cc' | 'skin';
  skinCount: number;
}

export interface LiveBettor {
  playerId: string;
  username: string;
  bets: LiveBettorBet[];
  totalBetCC: string;
  totalPayoutCC: string;
  level?: number;
}

interface Props {
  bettors: LiveBettor[];
  myPlayerId: string | null;
  winningColor: RouletteColor | null;
  isRoundActive: boolean;
  totalPotCC: bigint;
}

const MAX_PER_COLUMN = 20;

const COLOR_META: Record<RouletteColor, { bg: string; label: string; symbol: string }> = {
  red:   { bg: '#dc2626', label: 'KIRMIZI', symbol: 'R' },
  green: { bg: '#10b981', label: 'YEŞİL',   symbol: '★' },
  black: { bg: '#1f2937', label: 'SİYAH',   symbol: 'B' },
};

export function LiveBettors({ bettors, myPlayerId, winningColor, isRoundActive, totalPotCC }: Props) {
  // Renk başına bet listesini ayır
  const byColor: Record<RouletteColor, { bettor: LiveBettor; bet: LiveBettorBet }[]> = useMemo(() => {
    const out: Record<RouletteColor, { bettor: LiveBettor; bet: LiveBettorBet }[]> = {
      red: [], green: [], black: [],
    };
    for (const b of bettors) {
      for (const cb of b.bets) {
        out[cb.color].push({ bettor: b, bet: cb });
      }
    }
    // Her renkte: önce ben, sonra en yüksek bahis
    for (const c of ['red', 'green', 'black'] as const) {
      out[c].sort((a, b) => {
        const aMe = a.bettor.playerId === myPlayerId ? 1 : 0;
        const bMe = b.bettor.playerId === myPlayerId ? 1 : 0;
        if (aMe !== bMe) return bMe - aMe; // me first
        return BigInt(b.bet.betCC) > BigInt(a.bet.betCC) ? 1 : -1;
      });
    }
    return out;
  }, [bettors, myPlayerId]);

  const totalBettorsCount = bettors.length;

  return (
    <div
      className="relative overflow-hidden rounded-[14px] border"
      style={{
        background: 'var(--color-surface-primary)',
        borderColor: 'var(--color-border-default)',
      }}
    >
      {/* Üst kenar accent */}
      <div
        className="absolute left-4 right-4 top-0 h-[2px]"
        style={{ background: 'var(--color-accent)' }}
      />

      {/* Header */}
      <div
        className="flex items-center justify-between px-[18px] py-[14px]"
        style={{ borderBottom: '1px solid var(--color-border-subtle)' }}
      >
        <div
          className="flex items-center gap-[22px] text-[12px] tabular-nums"
          style={{ color: 'var(--color-label-secondary)' }}
        >
          <span className="flex items-center gap-2">
            <span
              className="inline-block size-[6px] rounded-full"
              style={{
                background: isRoundActive ? 'var(--color-win)' : 'var(--color-label-tertiary)',
                boxShadow: isRoundActive ? '0 0 0 4px rgba(34,160,107,0.20)' : 'none',
                animation: isRoundActive ? 'crash-pulse 1.6s infinite' : 'none',
              }}
            />
            <span>
              <b style={{ color: 'var(--color-label-primary)', fontWeight: 700 }}>{totalBettorsCount}</b> oyuncu
            </span>
          </span>
          <span>
            Toplam pot: <b style={{ color: 'var(--color-label-primary)', fontWeight: 700 }}>{formatCC(totalPotCC)}</b>
          </span>
        </div>
      </div>

      {/* 3 sütun */}
      <div className="grid grid-cols-3 gap-0">
        {(['red', 'green', 'black'] as const).map((c) => (
          <ColorColumn
            key={c}
            color={c}
            entries={byColor[c]}
            myPlayerId={myPlayerId}
            isWinner={winningColor === c}
            isAnyWinnerKnown={winningColor !== null}
          />
        ))}
      </div>
    </div>
  );
}

function ColorColumn({
  color, entries, myPlayerId, isWinner, isAnyWinnerKnown,
}: {
  color: RouletteColor;
  entries: { bettor: LiveBettor; bet: LiveBettorBet }[];
  myPlayerId: string | null;
  isWinner: boolean;
  isAnyWinnerKnown: boolean;
}) {
  const meta = COLOR_META[color];
  const totalCC = entries.reduce((s, e) => s + BigInt(e.bet.betCC), 0n);
  return (
    <div
      className="border-l first:border-l-0"
      style={{
        borderColor: 'var(--color-border-subtle)',
        opacity: isAnyWinnerKnown && !isWinner ? 0.55 : 1,
        transition: 'opacity 250ms',
      }}
    >
      {/* Renk başlığı */}
      <div
        className="flex items-center justify-between px-3 py-2"
        style={{
          background: isWinner ? `${meta.bg}1f` : 'var(--color-surface-tertiary)',
          borderBottom: '1px solid var(--color-border-subtle)',
        }}
      >
        <div className="flex items-center gap-2">
          <span
            className="grid size-[20px] place-items-center rounded-[5px] text-[10px] font-bold"
            style={{ background: meta.bg, color: '#fff' }}
          >
            {meta.symbol}
          </span>
          <span className="text-[10px] font-bold uppercase" style={{ letterSpacing: '0.08em', color: 'var(--color-label-primary)' }}>
            {meta.label}
          </span>
        </div>
        <div className="text-right">
          <div className="text-[10px] font-bold tabular-nums" style={{ color: 'var(--color-label-secondary)' }}>
            {entries.length}
          </div>
          <div className="text-[9px] tabular-nums" style={{ color: 'var(--color-label-tertiary)' }}>
            {formatCC(totalCC)}
          </div>
        </div>
      </div>

      {/* Liste */}
      {entries.length === 0 ? (
        <div className="px-3 py-6 text-center text-[10px]" style={{ color: 'var(--color-label-tertiary)' }}>
          henüz bahis yok
        </div>
      ) : (
        <ul className="max-h-[340px] overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
          {entries.slice(0, MAX_PER_COLUMN).map(({ bettor, bet }) => {
            const isMe = bettor.playerId === myPlayerId;
            const won = isWinner;
            const lost = isAnyWinnerKnown && !isWinner;
            const initial = bettor.username.charAt(0).toUpperCase();
            const betCC = BigInt(bet.betCC);
            const payoutCC = BigInt(bet.payoutCC);
            const net = payoutCC - betCC;
            return (
              <li
                key={`${bettor.playerId}:${bet.color}`}
                className={cn('flex items-center justify-between px-3 py-[7px] text-[11px]')}
                style={{
                  borderBottom: '1px solid var(--color-border-subtle)',
                  background: isMe ? 'var(--color-accent-soft)' : 'transparent',
                }}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="grid size-[20px] shrink-0 place-items-center rounded-full border-[1.5px] text-[10px] font-bold"
                    style={{
                      background: 'var(--color-surface-primary)',
                      borderColor: meta.bg,
                      color: meta.bg,
                    }}
                  >
                    {initial}
                  </span>
                  <span
                    className="truncate font-semibold"
                    style={{ color: 'var(--color-label-primary)' }}
                  >
                    {bettor.username}
                    {isMe && <span className="ml-1 text-[8px] uppercase opacity-70">(sen)</span>}
                  </span>
                  {bet.mode === 'skin' && bet.skinCount > 0 && (
                    <span
                      className="rounded-[3px] px-1 text-[8px] font-bold"
                      style={{ background: 'rgba(136,71,255,0.12)', color: 'var(--color-rarity-restricted)' }}
                    >
                      {bet.skinCount}s
                    </span>
                  )}
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  {won && payoutCC > 0n ? (
                    <span className="font-bold" style={{ color: 'var(--color-win)' }}>+{formatCC(net)}</span>
                  ) : lost ? (
                    <span className="line-through" style={{ color: 'var(--color-loss)', opacity: 0.7 }}>−{formatCC(betCC)}</span>
                  ) : (
                    <span className="font-bold" style={{ color: 'var(--color-label-primary)' }}>{formatCC(betCC)}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
