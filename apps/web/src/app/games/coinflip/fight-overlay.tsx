'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { X } from 'lucide-react';
import type { CoinflipSide } from '@crazycase/game-coinflip';
import { formatUsd } from '@/lib/format';
import { Coin3D } from './coin-3d';

interface Participant {
  playerId: string;
  username: string;
  side: CoinflipSide;
}

interface Props {
  /** Açık olduğunda gösterilir. */
  open: boolean;
  onClose: () => void;
  betCC: string;
  creator: Participant;
  opponent: Participant | null;
  state: 'fighting' | 'settled';
  result: {
    winnerSide: CoinflipSide;
    winnerId: string;
    payoutCC: string;
  } | null;
  /** Bu oyuncu izleyici mi yoksa katılımcı mı? */
  myPlayerId: string;
}

/**
 * Fight overlay: full-screen modal. fighting iken coin döner; settled olunca
 * coin sonuç yüzüne yapışır + win/lose backdrop görseli açılır + payout
 * gösterilir. ESC veya X ile kapatılabilir.
 */
export function FightOverlay({
  open, onClose, betCC, creator, opponent, state, result, myPlayerId,
}: Props) {
  const [autoClose, setAutoClose] = useState<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Settled olduktan 4sn sonra otomatik kapan.
  useEffect(() => {
    if (state !== 'settled') return;
    const id = setTimeout(onClose, 4000);
    setAutoClose(id);
    return () => clearTimeout(id);
  }, [state, onClose]);

  useEffect(() => () => { if (autoClose !== null) clearTimeout(autoClose); }, [autoClose]);

  if (!open) return null;

  const isParticipant =
    creator.playerId === myPlayerId ||
    (opponent !== null && opponent.playerId === myPlayerId);
  const mySide =
    creator.playerId === myPlayerId
      ? creator.side
      : opponent?.playerId === myPlayerId
        ? opponent.side
        : null;
  const iWon = state === 'settled' && result !== null && mySide !== null && result.winnerSide === mySide;
  const iLost = state === 'settled' && result !== null && mySide !== null && result.winnerSide !== mySide;

  const totalPot = (BigInt(betCC) * 2n).toString();
  const winnerSide = result?.winnerSide ?? null;
  const coinFace: CoinflipSide = winnerSide ?? creator.side;
  const spinning = state === 'fighting';

  // Backdrop: katılımcıysam kazandı/kaybetti backdrop'u, izleyiciysem
  // her zaman win backdrop (heyecan korur).
  const backdropSrc =
    state === 'fighting'
      ? '/scenes/coinflip-hero.jpg'
      : isParticipant
        ? (iWon ? '/scenes/coinflip-win.jpg' : '/scenes/coinflip-loss.jpg')
        : '/scenes/coinflip-win.jpg';

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center"
      style={{ background: 'rgba(5,8,12,0.85)', backdropFilter: 'blur(8px)' }}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[820px] overflow-hidden rounded-3xl border"
        style={{
          borderColor: 'rgba(255,255,255,0.08)',
          background: '#13161c',
          minHeight: 500,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cinematic backdrop */}
        <Image
          src={backdropSrc}
          alt=""
          aria-hidden
          fill
          priority
          sizes="(max-width: 1280px) 100vw, 820px"
          className="object-cover transition-opacity duration-500"
          style={{ opacity: 0.45 }}
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(11,13,18,0.6) 0%, rgba(11,13,18,0.4) 50%, rgba(11,13,18,0.9) 100%)',
          }}
        />

        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 z-10 grid h-8 w-8 place-items-center rounded-full transition-colors"
          style={{ background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.85)' }}
          aria-label="Kapat"
        >
          <X size={16} />
        </button>

        <div className="relative z-[1] flex flex-col items-center gap-6 px-6 py-8">
          {/* Header: T player ← bet → CT player */}
          <div className="grid w-full items-center" style={{ gridTemplateColumns: '1fr auto 1fr' }}>
            <PlayerBadge
              side={creator.side}
              username={creator.username}
              isWinner={state === 'settled' && winnerSide === creator.side}
              isLoser={state === 'settled' && winnerSide !== null && winnerSide !== creator.side}
              align="left"
            />
            <div className="flex flex-col items-center px-4">
              <div className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.4)' }}>
                Pot
              </div>
              <div className="text-[22px] font-bold tabular-nums" style={{ color: '#34d399' }}>
                {formatUsd(BigInt(totalPot))}
              </div>
            </div>
            {opponent !== null ? (
              <PlayerBadge
                side={opponent.side}
                username={opponent.username}
                isWinner={state === 'settled' && winnerSide === opponent.side}
                isLoser={state === 'settled' && winnerSide !== null && winnerSide !== opponent.side}
                align="right"
              />
            ) : (
              <div className="text-right text-[12px]" style={{ color: 'rgba(255,255,255,0.45)' }}>
                Rakip bekleniyor…
              </div>
            )}
          </div>

          {/* Coin */}
          <div className="my-2">
            <Coin3D face={coinFace} spinning={spinning} size={240} />
          </div>

          {/* Result */}
          <div className="flex min-h-[80px] flex-col items-center gap-2">
            {state === 'fighting' && (
              <div className="text-[14px] font-bold uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.85)' }}>
                Coin atılıyor…
              </div>
            )}
            {state === 'settled' && winnerSide !== null && result !== null && (
              <>
                <div
                  className="text-[34px] font-bold uppercase leading-none tracking-tight"
                  style={{
                    color: winnerSide === 'T' ? '#fbbf24' : '#38bdf8',
                    textShadow: `0 0 32px ${winnerSide === 'T' ? 'rgba(251,191,36,0.5)' : 'rgba(56,189,248,0.5)'}`,
                  }}
                >
                  {winnerSide} Kazandı
                </div>
                {isParticipant && (
                  <div
                    className="rounded-full px-4 py-1 text-[14px] font-bold tabular-nums"
                    style={{
                      background: iWon ? 'rgba(16,185,129,0.18)' : 'rgba(244,63,94,0.12)',
                      color: iWon ? '#34d399' : '#f87171',
                      border: iWon ? '1px solid rgba(16,185,129,0.4)' : '1px solid rgba(244,63,94,0.3)',
                    }}
                  >
                    {iWon
                      ? `+${formatUsd(BigInt(result.payoutCC) - BigInt(betCC))}`
                      : `−${formatUsd(BigInt(betCC))}`}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function PlayerBadge({
  side, username, isWinner, isLoser, align,
}: {
  side: CoinflipSide;
  username: string;
  isWinner: boolean;
  isLoser: boolean;
  align: 'left' | 'right';
}) {
  const coinSrc = side === 'T' ? '/scenes/coinflip-coin-t.png' : '/scenes/coinflip-coin-ct.png';
  const accent = side === 'T' ? '#fbbf24' : '#38bdf8';
  return (
    <div
      className="flex items-center gap-2"
      style={{
        flexDirection: align === 'right' ? 'row-reverse' : 'row',
        opacity: isLoser ? 0.45 : 1,
        transition: 'opacity 0.5s',
      }}
    >
      <div
        className="relative h-12 w-12 overflow-hidden rounded-full border-2"
        style={{
          borderColor: isWinner ? '#10b981' : accent,
          boxShadow: isWinner ? '0 0 24px rgba(16,185,129,0.55)' : undefined,
        }}
      >
        <Image src={coinSrc} alt="" aria-hidden fill sizes="48px" className="object-cover" />
      </div>
      <div style={{ textAlign: align }}>
        <div className="text-[10px] font-bold uppercase tracking-widest" style={{ color: accent }}>
          {side}
        </div>
        <div className="max-w-[140px] truncate text-[13px] font-semibold" style={{ color: 'rgba(255,255,255,0.96)' }}>
          {username}
        </div>
      </div>
    </div>
  );
}
