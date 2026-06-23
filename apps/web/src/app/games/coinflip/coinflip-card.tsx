'use client';

import Image from 'next/image';
import type { CoinflipSide } from '@crazycase/game-coinflip';
import { formatUsd } from '@/lib/format';
import { sfxClick } from './coinflip-audio';

export interface CoinflipCardData {
  id: string;
  createdBy: { playerId: string; username: string };
  side: CoinflipSide;
  betCC: string;
  opponent: { playerId: string; username: string } | null;
  state: 'open' | 'fighting' | 'settled';
  result: {
    winnerSide: CoinflipSide;
    winnerId: string;
    payoutCC: string;
  } | null;
}

interface Props {
  data: CoinflipCardData;
  myPlayerId: string;
  /** Bahis tutarı kullanıcı bakiyesinden büyükse JOIN disabled. */
  canJoin: boolean;
  onJoin: (id: string) => void;
  onWatch?: (id: string) => void;
}

const SIDE_TONE: Record<CoinflipSide, {
  bg: string; border: string; ring: string; text: string; coin: string;
}> = {
  T:  {
    bg: 'linear-gradient(135deg, rgba(251,146,60,0.18) 0%, rgba(251,146,60,0.04) 100%)',
    border: 'rgba(251,146,60,0.45)',
    ring: 'rgba(251,146,60,0.65)',
    text: '#fbbf24',
    coin: '/scenes/coinflip-coin-t.png',
  },
  CT: {
    bg: 'linear-gradient(135deg, rgba(56,189,248,0.18) 0%, rgba(56,189,248,0.04) 100%)',
    border: 'rgba(56,189,248,0.45)',
    ring: 'rgba(56,189,248,0.65)',
    text: '#38bdf8',
    coin: '/scenes/coinflip-coin-ct.png',
  },
};

export function CoinflipCard({ data, myPlayerId, canJoin, onJoin, onWatch }: Props) {
  const totalPot = (BigInt(data.betCC) * 2n).toString();
  const creatorSide = data.side;
  const opponentSide: CoinflipSide = creatorSide === 'T' ? 'CT' : 'T';

  const isMine =
    data.createdBy.playerId === myPlayerId ||
    (data.opponent !== null && data.opponent.playerId === myPlayerId);
  const isOpen = data.state === 'open';
  const isFighting = data.state === 'fighting';
  const isSettled = data.state === 'settled';
  const winnerSide = data.result?.winnerSide ?? null;

  const creatorWon = isSettled && winnerSide === creatorSide;
  const opponentWon = isSettled && winnerSide === opponentSide;

  return (
    <div
      className="relative overflow-hidden rounded-2xl border"
      style={{
        borderColor: 'rgba(255,255,255,0.06)',
        background: '#13161c',
      }}
    >
      <div
        className="grid items-stretch"
        style={{ gridTemplateColumns: '1fr auto 1fr' }}
      >
        <SidePanel
          side={creatorSide}
          username={data.createdBy.username}
          isMine={data.createdBy.playerId === myPlayerId}
          isWinner={creatorWon}
          isLoser={opponentWon}
        />

        <CentralColumn
          state={data.state}
          betCC={data.betCC}
          totalPot={totalPot}
          isMine={isMine}
          canJoin={canJoin && isOpen && !isMine}
          onJoin={() => { sfxClick(); onJoin(data.id); }}
          onWatch={onWatch ? () => { sfxClick(); onWatch(data.id); } : undefined}
          winnerSide={winnerSide}
          payoutCC={data.result?.payoutCC ?? null}
        />

        {data.opponent !== null ? (
          <SidePanel
            side={opponentSide}
            username={data.opponent.username}
            isMine={data.opponent.playerId === myPlayerId}
            isWinner={opponentWon}
            isLoser={creatorWon}
          />
        ) : (
          <EmptySlot
            side={opponentSide}
            canJoin={canJoin && isOpen && !isMine}
            onJoin={() => { sfxClick(); onJoin(data.id); }}
          />
        )}
      </div>

      {isFighting && (
        <div
          className="absolute inset-x-0 top-0 h-0.5 animate-pulse"
          style={{
            background: 'linear-gradient(90deg, transparent 0%, #f97316 30%, #fff 50%, #38bdf8 70%, transparent 100%)',
          }}
        />
      )}
    </div>
  );
}

function SidePanel({
  side, username, isMine, isWinner, isLoser,
}: {
  side: CoinflipSide;
  username: string;
  isMine: boolean;
  isWinner: boolean;
  isLoser: boolean;
}) {
  const tone = SIDE_TONE[side];
  return (
    <div
      className="relative flex flex-col items-center justify-center gap-2 px-5 py-5"
      style={{
        background: tone.bg,
        opacity: isLoser ? 0.45 : 1,
        transition: 'opacity 0.4s',
      }}
    >
      <div
        className="relative h-14 w-14 overflow-hidden rounded-full border-2"
        style={{
          borderColor: isWinner ? '#10b981' : tone.border,
          boxShadow: isWinner ? '0 0 18px rgba(16,185,129,0.45)' : undefined,
        }}
      >
        <Image src={tone.coin} alt="" aria-hidden fill sizes="56px" className="object-cover" />
      </div>
      <div className="flex flex-col items-center">
        <div className="text-[11px] font-bold uppercase tracking-widest" style={{ color: tone.text }}>
          {side}
        </div>
        <div className="max-w-[140px] truncate text-[13px] font-semibold" style={{ color: 'rgba(255,255,255,0.92)' }}>
          {username}{isMine && <span className="ml-1 opacity-60">(sen)</span>}
        </div>
      </div>
      {isWinner && (
        <div className="rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest" style={{
          background: 'rgba(16,185,129,0.18)', color: '#34d399',
        }}>
          Kazandı
        </div>
      )}
    </div>
  );
}

function EmptySlot({ side, canJoin, onJoin }: { side: CoinflipSide; canJoin: boolean; onJoin: () => void }) {
  const tone = SIDE_TONE[side];
  return (
    <div
      className="relative flex flex-col items-center justify-center gap-2 border-l border-dashed px-5 py-5"
      style={{
        borderColor: 'rgba(255,255,255,0.08)',
        background: 'rgba(255,255,255,0.02)',
      }}
    >
      <div
        className="grid h-14 w-14 place-items-center rounded-full border-2 border-dashed"
        style={{ borderColor: tone.border, opacity: 0.55 }}
      >
        <span className="text-[18px]" style={{ color: tone.text }}>?</span>
      </div>
      <div className="text-[11px] font-bold uppercase tracking-widest" style={{ color: tone.text }}>
        {side}
      </div>
      <button
        type="button"
        onClick={onJoin}
        disabled={!canJoin}
        className="rounded-md px-3 py-1 text-[11px] font-bold uppercase tracking-widest transition-colors disabled:cursor-not-allowed disabled:opacity-40"
        style={{
          background: canJoin ? '#10b981' : 'rgba(255,255,255,0.06)',
          color: canJoin ? '#06241b' : 'rgba(255,255,255,0.4)',
        }}
      >
        Katıl
      </button>
    </div>
  );
}

function CentralColumn({
  state, betCC, totalPot, isMine, canJoin, onJoin, onWatch, winnerSide, payoutCC,
}: {
  state: 'open' | 'fighting' | 'settled';
  betCC: string;
  totalPot: string;
  isMine: boolean;
  canJoin: boolean;
  onJoin: () => void;
  onWatch?: () => void;
  winnerSide: CoinflipSide | null;
  payoutCC: string | null;
}) {
  return (
    <div className="flex min-w-[160px] flex-col items-center justify-center gap-1.5 px-4 py-5">
      <div className="text-[9px] font-bold uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.4)' }}>
        Bahis
      </div>
      <div className="text-[18px] font-bold tabular-nums" style={{ color: 'rgba(255,255,255,0.96)' }}>
        {formatUsd(BigInt(betCC))}
      </div>
      <div className="text-[10px]" style={{ color: 'rgba(255,255,255,0.45)' }}>
        Pot: <span className="font-semibold tabular-nums" style={{ color: '#34d399' }}>{formatUsd(BigInt(totalPot))}</span>
      </div>

      <div className="mt-2">
        {state === 'open' && !isMine && (
          <button
            type="button"
            onClick={onJoin}
            disabled={!canJoin}
            className="rounded-lg px-3 py-1.5 text-[11px] font-bold uppercase tracking-widest transition-colors disabled:cursor-not-allowed disabled:opacity-40"
            style={{
              background: canJoin ? '#10b981' : 'rgba(255,255,255,0.06)',
              color: canJoin ? '#06241b' : 'rgba(255,255,255,0.4)',
            }}
          >
            Karşı Tarafa Katıl
          </button>
        )}
        {state === 'open' && isMine && (
          <span className="rounded-md border px-2 py-1 text-[10px] font-bold uppercase tracking-widest" style={{
            borderColor: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.5)',
          }}>
            Rakip bekleniyor…
          </span>
        )}
        {state === 'fighting' && (
          <button
            type="button"
            onClick={onWatch}
            className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest transition-colors hover:border-white/30"
            style={{ borderColor: 'rgba(255,255,255,0.14)', color: '#34d399', background: 'rgba(16,185,129,0.08)' }}
          >
            <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full" style={{ background: '#10b981' }} />
            Canlı izle
          </button>
        )}
        {state === 'settled' && payoutCC !== null && winnerSide !== null && (
          <div className="text-center">
            <div className="text-[9px] font-bold uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.4)' }}>
              Sonuç
            </div>
            <div className="text-[12px] font-bold tabular-nums" style={{ color: SIDE_TONE[winnerSide].text }}>
              {winnerSide} +{formatUsd(BigInt(payoutCC))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
