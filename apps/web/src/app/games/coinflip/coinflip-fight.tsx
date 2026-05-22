'use client';

import { useEffect, useMemo, useState } from 'react';
import { Crown, Skull } from 'lucide-react';
import type { CoinflipSide } from '@crazycase/game-coinflip';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import type { CoinflipSerialised } from '@/lib/coinflip-lobby';
import { formatCC } from '@/lib/format';
import { sideColor, sideLabel, sideName, oppositeSide } from './side-tokens';

interface Props {
  cf: CoinflipSerialised;
  myPlayerId: string | null;
  fightDurationMs: number;
  /** Wall-clock ms the fight animation should run for. Used by the reveal logic. */
}

/**
 * Full-bleed coin-flip view. Spins via CSS `transform-style: preserve-3d` and
 * a `rotateY` animation. While the coinflip is `fighting` the coin keeps
 * tumbling; when the snapshot flips to `settled` we stop on the winning face.
 *
 * Both player avatars sit either side of the coin with their side badges,
 * bet, and (after settle) payout breakdown.
 */
export function CoinflipFight({ cf, myPlayerId, fightDurationMs }: Props) {
  const opponentSide: CoinflipSide = oppositeSide(cf.side);
  const settled = cf.state === 'settled';
  const winnerSide: CoinflipSide | null = cf.result?.winnerSide ?? null;

  // Smooth countdown for the "atılıyor" timer.
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    if (cf.state !== 'fighting') return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [cf.state]);

  const remainingMs = useMemo(() => {
    if (cf.state !== 'fighting' || cf.fightStartedAt === null) return 0;
    return Math.max(0, fightDurationMs - (now - cf.fightStartedAt));
  }, [cf.state, cf.fightStartedAt, now, fightDurationMs]);

  const bet = BigInt(cf.betCC);
  const pot = bet * 2n;
  const payout = cf.result === null ? null : BigInt(cf.result.payoutCC);

  const creatorIsWinner = settled && winnerSide === cf.side;
  const opponentIsWinner = settled && winnerSide === opponentSide;

  const iAmCreator = myPlayerId !== null && cf.createdBy.playerId === myPlayerId;
  const iAmOpponent = myPlayerId !== null && cf.opponent?.playerId === myPlayerId;
  const iWon = settled && cf.result?.winnerId === myPlayerId;
  const iInvolved = iAmCreator || iAmOpponent;

  return (
    <Card variant="glass" padding="md" radius="xl" className="relative overflow-hidden">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <Seat
          username={cf.createdBy.username}
          playerId={cf.createdBy.playerId}
          side={cf.side}
          align="left"
          isWinner={creatorIsWinner}
          isLoser={opponentIsWinner}
          settled={settled}
        />

        <CoinVisual
          state={cf.state}
          targetSide={winnerSide ?? cf.side}
          durationMs={fightDurationMs}
        />

        <Seat
          username={cf.opponent?.username ?? 'Rakip'}
          playerId={cf.opponent?.playerId ?? `empty-${cf.id}`}
          side={opponentSide}
          align="right"
          isWinner={opponentIsWinner}
          isLoser={creatorIsWinner}
          settled={settled}
        />
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <StatLine label="Bahis" value={`${formatCC(bet)} CC`} />
        <StatLine label="Pot" value={`${formatCC(pot)} CC`} highlight />
        <StatLine
          label="Durum"
          value={
            cf.state === 'fighting'
              ? `${(remainingMs / 1000).toFixed(1)}sn`
              : settled
                ? `${sideLabel(winnerSide ?? cf.side)} kazandı`
                : 'Bekleniyor'
          }
        />
      </div>

      {settled && payout !== null && (
        <div
          className={`mt-3 rounded-[--radius-md] px-3 py-2 text-center text-[13px] font-semibold ${
            iInvolved
              ? iWon
                ? 'bg-[color:var(--color-system-green)]/15 text-[color:var(--color-system-green)]'
                : 'bg-[color:var(--color-system-red)]/15 text-[color:var(--color-system-red)]'
              : 'bg-[color:var(--color-surface-tertiary)] text-[color:var(--color-label-secondary)]'
          }`}
        >
          {iInvolved
            ? iWon
              ? `+${formatCC(payout - bet)} CC kazandın!`
              : `−${formatCC(bet)} CC kaybettin.`
            : `Kazanan ${formatCC(payout)} CC aldı.`}
        </div>
      )}
    </Card>
  );
}

function Seat({
  username,
  playerId,
  side,
  align,
  isWinner,
  isLoser,
  settled,
}: {
  username: string;
  playerId: string;
  side: CoinflipSide;
  align: 'left' | 'right';
  isWinner: boolean;
  isLoser: boolean;
  settled: boolean;
}) {
  const color = sideColor(side);
  return (
    <div
      className={`flex flex-col items-center gap-1.5 text-center ${align === 'left' ? 'sm:items-end sm:text-right' : 'sm:items-start sm:text-left'}`}
    >
      <div className="relative">
        <Avatar
          seed={playerId}
          name={username}
          size={56}
          ring={isWinner ? 'success' : 'none'}
          className={isLoser ? 'opacity-40 grayscale' : ''}
        />
        {settled && (
          <span
            className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full text-white"
            style={{
              backgroundColor: isWinner
                ? 'var(--color-system-green)'
                : 'var(--color-system-red)',
            }}
          >
            {isWinner ? (
              <Crown className="h-3 w-3" aria-hidden />
            ) : (
              <Skull className="h-3 w-3" aria-hidden />
            )}
          </span>
        )}
      </div>
      <div
        className={`max-w-[140px] truncate text-[13px] font-semibold ${isLoser ? 'text-[color:var(--color-label-tertiary)]' : 'text-[color:var(--color-label-primary)]'}`}
        title={username}
      >
        {username}
      </div>
      <span
        className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
        style={{
          backgroundColor: `${color}26`,
          color,
          boxShadow: `inset 0 0 0 1px ${color}55`,
        }}
        aria-label={sideName(side)}
      >
        {sideLabel(side)}
      </span>
    </div>
  );
}

/**
 * 3D coin. Two faces (T/CT) glued back-to-back via translateZ. While
 * `fighting` we rotateY continuously with a long animation; once `settled`
 * we snap the transform to either 0deg (T face front) or 180deg (CT face
 * front) so the winning side is what the user sees.
 */
function CoinVisual({
  state,
  targetSide,
  durationMs,
}: {
  state: CoinflipSerialised['state'];
  targetSide: CoinflipSide;
  durationMs: number;
}) {
  const spinning = state === 'fighting';
  // T is at 0deg, CT at 180deg. While spinning we run a CSS animation; when
  // settled we lock to the winning face.
  const targetDeg = targetSide === 'T' ? 0 : 180;

  // Inline keyframes so we don't need a global CSS file change. Component
  // mounts once per coinflip id so the animation restarts naturally.
  const spinAnimation: React.CSSProperties = spinning
    ? {
        animation: `coinflip-spin ${durationMs}ms cubic-bezier(0.17, 0.67, 0.32, 1) forwards`,
      }
    : { transform: `rotateY(${targetDeg + (state === 'settled' ? 0 : 0)}deg)` };

  return (
    <div
      className="relative flex h-32 w-32 items-center justify-center sm:h-40 sm:w-40"
      style={{ perspective: '900px' }}
    >
      <style>{`
        @keyframes coinflip-spin {
          0% { transform: rotateY(0deg); }
          100% { transform: rotateY(${targetDeg + 3600}deg); }
        }
        @keyframes coinflip-glow-T {
          0%, 100% { box-shadow: 0 0 60px var(--color-system-orange); }
          50% { box-shadow: 0 0 90px var(--color-system-orange); }
        }
        @keyframes coinflip-glow-CT {
          0%, 100% { box-shadow: 0 0 60px var(--color-system-blue); }
          50% { box-shadow: 0 0 90px var(--color-system-blue); }
        }
      `}</style>
      <div
        className="relative h-full w-full rounded-full"
        style={{
          transformStyle: 'preserve-3d',
          ...spinAnimation,
        }}
      >
        <CoinFace side="T" />
        <CoinFace side="CT" />
        {/* Edge — sliver of darker ring to give the coin thickness when nearly side-on. */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{
            transform: 'translateZ(0px)',
            boxShadow: 'inset 0 0 0 2px rgba(0,0,0,0.18)',
          }}
        />
      </div>
      {state === 'settled' && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{
            animation: `coinflip-glow-${targetSide} 1.6s ease-in-out infinite`,
          }}
        />
      )}
    </div>
  );
}

function CoinFace({ side }: { side: CoinflipSide }) {
  const color = sideColor(side);
  // T face sits at translateZ(8px); CT face sits at rotateY(180deg) translateZ(8px)
  // so they form a coin with ~16px of thickness.
  const transform = side === 'T' ? 'translateZ(8px)' : 'rotateY(180deg) translateZ(8px)';
  return (
    <div
      className="absolute inset-0 flex items-center justify-center rounded-full font-extrabold uppercase tracking-tight text-white"
      style={{
        transform,
        backfaceVisibility: 'hidden',
        background: `radial-gradient(circle at 30% 30%, ${color}, color-mix(in srgb, ${color} 60%, #000))`,
        boxShadow: `inset 0 -8px 24px rgba(0,0,0,0.35), inset 0 8px 18px rgba(255,255,255,0.18), 0 12px 30px ${color}55`,
        fontSize: 'clamp(22px, 4.5vw, 36px)',
      }}
    >
      <span style={{ textShadow: '0 2px 6px rgba(0,0,0,0.35)' }}>{sideLabel(side)}</span>
    </div>
  );
}

function StatLine({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)] px-2 py-1.5">
      <div className="text-[9px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {label}
      </div>
      <div
        className={`text-[13px] font-bold tabular-nums ${highlight === true ? 'text-[color:var(--color-accent)]' : 'text-[color:var(--color-label-primary)]'}`}
      >
        {value}
      </div>
    </div>
  );
}
