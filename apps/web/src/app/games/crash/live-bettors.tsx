'use client';

import { useMemo } from 'react';
import { formatUsd } from '@/lib/format';

export interface LiveBettor {
  playerId: string;
  userId?: string;
  username: string;
  mode?: 'cc' | 'skin';
  skinCount?: number;
  betCC: string;
  autoCashout: number | null;
  cashedOutAt: number | null;
  payoutCC: string;
  level?: number;
}

interface Props {
  bettors: LiveBettor[];
  myPlayerId: string | null;
  isRoundActive: boolean;
}

const AVATAR_GRADIENTS: { from: string; to: string }[] = [
  { from: '#6366f1', to: '#312e81' },
  { from: '#22c55e', to: '#15803d' },
  { from: '#ef4444', to: '#7f1d1d' },
  { from: '#a78bfa', to: '#5b21b6' },
  { from: '#06b6d4', to: '#0e7490' },
  { from: '#ec4899', to: '#9f1239' },
  { from: '#fbbf24', to: '#b45309' },
  { from: '#f59e0b', to: '#d97706' },
];

function pickGradient(seed: string): { from: string; to: string } {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_GRADIENTS[Math.abs(h) % AVATAR_GRADIENTS.length]!;
}

export function LiveBettors({ bettors, myPlayerId, isRoundActive }: Props) {
  const isMine = (playerId: string): boolean => {
    if (myPlayerId === null) return false;
    return playerId === myPlayerId || playerId.startsWith(`${myPlayerId}:`);
  };

  const sorted = useMemo(() => {
    const mine = bettors.filter((b) => isMine(b.playerId));
    const others = bettors.filter((b) => !isMine(b.playerId));
    const cashed = others.filter((b) => b.cashedOutAt !== null);
    const playing = others.filter((b) => b.cashedOutAt === null);
    cashed.sort((a, b) => (b.cashedOutAt ?? 0) - (a.cashedOutAt ?? 0));
    playing.sort((a, b) => (BigInt(b.betCC) > BigInt(a.betCC) ? 1 : -1));
    mine.sort((a, b) => a.playerId.localeCompare(b.playerId));
    return [...mine, ...cashed, ...playing];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bettors, myPlayerId]);

  return (
    <aside
      className="flex h-full min-h-0 flex-col overflow-hidden"
      style={{
        background: '#13161c',
        borderLeft: '1px solid rgba(255,255,255,0.06)',
        fontFamily: 'var(--font-outfit)',
      }}
    >
      <div
        className="flex shrink-0 items-center justify-between px-[18px] py-3"
        style={{
          borderBottom: '1px solid rgba(255,255,255,0.06)',
          boxSizing: 'border-box',
        }}
      >
        <span
          className="py-[5px] text-[11px] font-extrabold uppercase"
          style={{ letterSpacing: '0.16em', color: 'rgba(255,255,255,0.5)', lineHeight: 1 }}
        >
          Canlı Bahisler
        </span>
        <span
          className="py-[5px] text-[11px] font-extrabold tabular-nums"
          style={{ color: '#10b981', lineHeight: 1 }}
        >
          {bettors.length}
        </span>
      </div>

      <div
        className="flex-1 overflow-y-auto py-1"
        style={{ scrollbarWidth: 'thin' }}
      >
        {sorted.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <div className="text-[12px] font-semibold" style={{ color: 'rgba(255,255,255,0.5)' }}>
              Bu round henüz bahis konulmamış
            </div>
          </div>
        ) : (
          sorted.map((b) => (
            <BettorRow
              key={b.playerId}
              bettor={b}
              isMe={isMine(b.playerId)}
              isRoundActive={isRoundActive}
            />
          ))
        )}
      </div>
    </aside>
  );
}

function BettorRow({
  bettor,
  isMe,
  isRoundActive,
}: {
  bettor: LiveBettor;
  isMe: boolean;
  isRoundActive: boolean;
}) {
  const bet = BigInt(bettor.betCC);
  const cashed = bettor.cashedOutAt !== null;
  const lost = !cashed && !isRoundActive;
  const initial = bettor.username.charAt(0).toUpperCase();
  const grad = pickGradient(bettor.playerId);

  return (
    <div
      className="grid items-center gap-[10px] px-[18px] py-2 text-[12px]"
      style={{
        gridTemplateColumns: '28px 1fr auto auto',
        background: isMe ? 'rgba(16,185,129,0.10)' : 'transparent',
        borderLeft: isMe ? '3px solid #10b981' : '3px solid transparent',
        paddingLeft: isMe ? 15 : 18,
        opacity: lost ? 0.45 : 1,
      }}
    >
      <div
        className="grid size-[28px] place-items-center rounded-full text-[11px] font-extrabold text-white"
        style={{ background: `linear-gradient(135deg, ${grad.from}, ${grad.to})` }}
      >
        {initial}
      </div>

      <span
        className="truncate font-bold"
        style={{ color: 'rgba(255,255,255,0.92)' }}
      >
        {bettor.username}
        {isMe && <span style={{ marginLeft: 4, opacity: 0.5 }}>(sen)</span>}
      </span>

      <span
        className="tabular-nums text-[11px] font-bold"
        style={{ color: 'rgba(255,255,255,0.55)' }}
      >
        {formatUsd(bet)}
      </span>

      <MultBadge cashedOutAt={bettor.cashedOutAt} lost={lost} />
    </div>
  );
}

function MultBadge({ cashedOutAt, lost }: { cashedOutAt: number | null; lost: boolean }) {
  if (cashedOutAt !== null) {
    return (
      <span
        className="rounded-[5px] px-[7px] py-[3px] text-[11px] font-extrabold tabular-nums"
        style={{
          background: 'rgba(16,185,129,0.16)',
          color: '#34d399',
          letterSpacing: '-0.02em',
        }}
      >
        {cashedOutAt.toFixed(2)}x
      </span>
    );
  }
  if (lost) {
    return (
      <span
        className="rounded-[5px] px-[7px] py-[3px] text-[11px] font-extrabold"
        style={{
          background: 'rgba(244,63,94,0.14)',
          color: '#f87171',
        }}
      >
        BUST
      </span>
    );
  }
  return (
    <span
      className="rounded-[5px] px-[7px] py-[3px] text-[11px] font-extrabold"
      style={{
        background: 'rgba(245,158,11,0.16)',
        color: '#fbbf24',
      }}
    >
      ···
    </span>
  );
}
