'use client';

import { Check, Hourglass, Swords, X } from 'lucide-react';
import type { CoinflipSide } from '@crazycase/game-coinflip';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/avatar';
import { formatCC } from '@/lib/format';
import type { CoinflipSerialised } from '@/lib/coinflip-lobby';
import { sideColor, sideLabel, sideName, oppositeSide } from './side-tokens';

interface Props {
  cf: CoinflipSerialised;
  myPlayerId: string | null;
  busyId: string | null;
  onJoin: (cf: CoinflipSerialised) => void;
  onOpenDetail?: (cf: CoinflipSerialised) => void;
}

export function CoinflipCard({ cf, myPlayerId, busyId, onJoin, onOpenDetail }: Props) {
  const isMine = myPlayerId !== null && cf.createdBy.playerId === myPlayerId;
  const iJoined = myPlayerId !== null && cf.opponent?.playerId === myPlayerId;
  const myInvolved = isMine || iJoined;
  const bet = BigInt(cf.betCC);
  const winnerSide: CoinflipSide | null = cf.result?.winnerSide ?? null;
  const winnerColor = winnerSide !== null ? sideColor(winnerSide) : null;

  return (
    <Card
      variant="solid"
      padding="md"
      radius="lg"
      className={`relative flex flex-col gap-3 transition ${
        cf.state === 'fighting' ? 'animate-pulse' : ''
      }`}
      style={
        winnerColor !== null
          ? { boxShadow: `inset 0 0 0 1px ${winnerColor}66` }
          : undefined
      }
    >
      <div className="flex items-center justify-between gap-2">
        <StateBadge state={cf.state} myInvolved={myInvolved} />
        <span className="text-[10px] uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
          {timeSince(cf.createdAt)}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2">
        <SeatSummary
          username={cf.createdBy.username}
          playerId={cf.createdBy.playerId}
          side={cf.side}
          isWinner={winnerSide === cf.side}
          state={cf.state}
        />
        <div className="text-center">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
            Bahis
          </div>
          <div className="font-bold tabular-nums text-[color:var(--color-label-primary)]">
            {formatCC(bet)} CC
          </div>
          <div className="mt-0.5 text-[10px] uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
            Pot {formatCC(bet * 2n)}
          </div>
        </div>
        <SeatSummary
          username={cf.opponent?.username ?? '—'}
          playerId={cf.opponent?.playerId ?? `empty-${cf.id}`}
          side={oppositeSide(cf.side)}
          empty={cf.opponent === null}
          isWinner={winnerSide !== null && winnerSide !== cf.side}
          state={cf.state}
        />
      </div>

      <CardAction
        cf={cf}
        isMine={isMine}
        iJoined={iJoined}
        busyId={busyId}
        onJoin={onJoin}
        onOpenDetail={onOpenDetail}
      />
    </Card>
  );
}

function StateBadge({ state, myInvolved }: { state: CoinflipSerialised['state']; myInvolved: boolean }) {
  if (state === 'open') {
    return (
      <Badge size="xs" tone="neutral" className="gap-1">
        <Hourglass className="h-3 w-3" aria-hidden />
        Açık
      </Badge>
    );
  }
  if (state === 'fighting') {
    return (
      <Badge size="xs" color="#0a84ff" className="gap-1 text-white">
        <Swords className="h-3 w-3" aria-hidden />
        Atılıyor
      </Badge>
    );
  }
  if (state === 'settled') {
    return (
      <Badge size="xs" tone={myInvolved ? 'accent' : 'neutral'} className="gap-1">
        <Check className="h-3 w-3" aria-hidden />
        Bitti
      </Badge>
    );
  }
  return null;
}

function SeatSummary({
  username,
  playerId,
  side,
  empty,
  isWinner,
  state,
}: {
  username: string;
  playerId: string;
  side: CoinflipSide;
  empty?: boolean;
  isWinner: boolean;
  state: CoinflipSerialised['state'];
}) {
  const color = sideColor(side);
  const lost = state === 'settled' && !isWinner;
  return (
    <div className="flex w-[42%] min-w-0 flex-col items-center gap-1.5 text-center">
      <div className="relative">
        {empty === true ? (
          <div
            className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-dashed text-[color:var(--color-label-tertiary)]"
            style={{ borderColor: color }}
          >
            <Hourglass className="h-4 w-4" aria-hidden />
          </div>
        ) : (
          <Avatar
            seed={playerId}
            name={username}
            size={40}
            className={lost ? 'opacity-50 grayscale' : ''}
          />
        )}
        {isWinner && (
          <span
            className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full text-white"
            style={{ backgroundColor: 'var(--color-system-green)' }}
          >
            <Check className="h-3 w-3" aria-hidden />
          </span>
        )}
      </div>
      <div
        className={`flex w-full items-center justify-center gap-1 truncate text-[11px] font-medium ${
          lost ? 'text-[color:var(--color-label-tertiary)]' : 'text-[color:var(--color-label-primary)]'
        }`}
        title={username}
      >
        {empty === true ? 'Bekleniyor…' : username}
      </div>
      <span
        className="rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider"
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

function CardAction({
  cf,
  isMine,
  iJoined,
  busyId,
  onJoin,
  onOpenDetail,
}: {
  cf: CoinflipSerialised;
  isMine: boolean;
  iJoined: boolean;
  busyId: string | null;
  onJoin: (cf: CoinflipSerialised) => void;
  onOpenDetail?: (cf: CoinflipSerialised) => void;
}) {
  if (cf.state === 'open') {
    if (isMine) {
      return (
        <Button variant="secondary" size="md" fullWidth disabled>
          Rakip bekleniyor…
        </Button>
      );
    }
    return (
      <Button
        variant="primary"
        size="md"
        fullWidth
        onClick={() => onJoin(cf)}
        loading={busyId === cf.id}
        leftIcon={<Swords className="h-4 w-4" aria-hidden />}
      >
        Katıl ({sideLabel(oppositeSide(cf.side))})
      </Button>
    );
  }
  if (cf.state === 'fighting') {
    return (
      <Button variant="secondary" size="md" fullWidth disabled>
        <Swords className="h-4 w-4" aria-hidden /> Atılıyor…
      </Button>
    );
  }
  // settled
  const myId = isMine
    ? cf.createdBy.playerId
    : iJoined
      ? cf.opponent?.playerId ?? null
      : null;
  const won = myId !== null && cf.result?.winnerId === myId;
  return (
    <Button
      variant="secondary"
      size="md"
      fullWidth
      onClick={onOpenDetail !== undefined ? () => onOpenDetail(cf) : undefined}
      leftIcon={
        iJoined || isMine ? (
          won ? (
            <Check className="h-4 w-4 text-[color:var(--color-system-green)]" aria-hidden />
          ) : (
            <X className="h-4 w-4 text-[color:var(--color-system-red)]" aria-hidden />
          )
        ) : undefined
      }
    >
      {iJoined || isMine
        ? won
          ? 'Kazandın · detay'
          : 'Kaybettin · detay'
        : 'PF detayı'}
    </Button>
  );
}

function timeSince(ts: number): string {
  const ms = Date.now() - ts;
  const s = Math.floor(ms / 1000);
  if (s < 5) return 'şimdi';
  if (s < 60) return `${s}sn`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}dk`;
  const h = Math.floor(m / 60);
  return `${h}sa`;
}
