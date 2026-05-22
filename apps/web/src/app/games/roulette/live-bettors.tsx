'use client';

import { Coins, Users } from 'lucide-react';
import type { RouletteColor } from '@crazycase/game-roulette';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { cn } from '@crazycase/ui/lib/cn';
import { formatCC } from '@/lib/format';

export interface LiveBettor {
  playerId: string;
  username: string;
  betsByColor: { red: string; black: string; green: string };
  totalBet: string;
  totalPayout: string;
  settled: boolean;
}

interface Props {
  bettors: LiveBettor[];
  myPlayerId: string | null;
  /** When settled, this is the colour that won so we can highlight winning bets. */
  winningColor: RouletteColor | null;
  className?: string;
}

export function LiveBettorsPanel({ bettors, myPlayerId, winningColor, className }: Props) {
  const sorted = [...bettors].sort((a, b) => {
    if (a.settled && b.settled) {
      return BigInt(b.totalPayout) > BigInt(a.totalPayout) ? 1 : -1;
    }
    return BigInt(b.totalBet) > BigInt(a.totalBet) ? 1 : -1;
  });

  const totalCC = bettors.reduce((sum, b) => sum + BigInt(b.totalBet), 0n);
  const winnersCount =
    winningColor === null
      ? 0
      : bettors.filter((b) => BigInt(b.betsByColor[winningColor]) > 0n).length;

  return (
    <Card variant="solid" padding="none" radius="lg" className={cn('flex flex-col overflow-hidden', className)}>
      <div className="flex items-center justify-between gap-2 border-b border-[color:var(--color-separator)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[color:var(--color-label-secondary)]" aria-hidden />
          <Heading level="headline" as="h3">
            Bahis yapanlar
          </Heading>
        </div>
        <div className="flex items-center gap-1.5">
          {winningColor !== null && winnersCount > 0 && (
            <Badge size="xs" tone="accent" className="tabular-nums">
              {winnersCount} kazanan
            </Badge>
          )}
          <Badge size="xs" tone="neutral" className="tabular-nums">
            {bettors.length}
          </Badge>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-b border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)]/50 px-4 py-2">
        <div className="flex items-center gap-1.5">
          <Coins className="h-3.5 w-3.5 text-[color:var(--color-accent)]" aria-hidden />
          <Text variant="caption" as="span" className="uppercase tracking-wider">
            Toplam pot
          </Text>
        </div>
        <span className="text-[14px] font-semibold tabular-nums text-[color:var(--color-label-primary)]">
          {formatCC(totalCC)} CC
        </span>
      </div>

      <ul className="flex-1 overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
        {sorted.length === 0 ? (
          <li className="flex h-full min-h-[180px] items-center justify-center px-4 py-6 text-center">
            <Text variant="footnote">
              Bekleyen bahis yok. Bahis penceresi açılınca buraya gelecek.
            </Text>
          </li>
        ) : (
          sorted.map((bettor) => (
            <BettorRow
              key={bettor.playerId}
              bettor={bettor}
              isMe={bettor.playerId === myPlayerId}
              winningColor={winningColor}
            />
          ))
        )}
      </ul>
    </Card>
  );
}

function BettorRow({
  bettor,
  isMe,
  winningColor,
}: {
  bettor: LiveBettor;
  isMe: boolean;
  winningColor: RouletteColor | null;
}) {
  const total = BigInt(bettor.totalBet);
  const payout = BigInt(bettor.totalPayout);
  const net = payout - total;
  const won = bettor.settled && payout > 0n;
  const lost = bettor.settled && payout === 0n;

  return (
    <li
      className={cn(
        'flex items-center gap-3 border-b border-[color:var(--color-separator)] px-3 py-2.5 transition-colors',
        won && 'bg-[color:var(--color-system-green)]/5',
        lost && 'bg-[color:var(--color-system-red)]/4',
        isMe && 'bg-[color:var(--color-accent)]/8',
      )}
    >
      <Avatar
        seed={bettor.playerId}
        name={bettor.username}
        size={32}
        ring={won ? 'success' : isMe ? 'accent' : 'none'}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <Text
            variant="callout"
            as="span"
            className={cn(
              'truncate font-medium',
              isMe ? 'text-[color:var(--color-accent)]' : 'text-[color:var(--color-label-primary)]',
            )}
          >
            {bettor.username}
          </Text>
          {isMe && (
            <Badge size="xs" tone="accent">
              Sen
            </Badge>
          )}
        </div>
        <ColorChips bets={bettor.betsByColor} winningColor={winningColor} />
      </div>
      <div className="shrink-0 text-right">
        <div className="text-[12px] font-semibold tabular-nums text-[color:var(--color-label-primary)]">
          {formatCC(total)} CC
        </div>
        {bettor.settled ? (
          won ? (
            <div className="text-[11px] tabular-nums text-[color:var(--color-system-green)]">
              +{formatCC(net)} CC
            </div>
          ) : (
            <div className="text-[11px] tabular-nums text-[color:var(--color-system-red)]">
              −{formatCC(total)} CC
            </div>
          )
        ) : (
          <div className="flex h-2 w-2 items-center justify-end">
            <div className="h-1.5 w-1.5 animate-pulse rounded-full bg-[color:var(--color-accent)]" />
          </div>
        )}
      </div>
    </li>
  );
}

function ColorChips({
  bets,
  winningColor,
}: {
  bets: { red: string; black: string; green: string };
  winningColor: RouletteColor | null;
}) {
  const entries: { color: RouletteColor; amount: bigint }[] = (
    [
      { color: 'red', amount: BigInt(bets.red) },
      { color: 'green', amount: BigInt(bets.green) },
      { color: 'black', amount: BigInt(bets.black) },
    ] as { color: RouletteColor; amount: bigint }[]
  ).filter((e) => e.amount > 0n);

  if (entries.length === 0) {
    return (
      <Text variant="caption" as="span">
        bahis yok
      </Text>
    );
  }

  return (
    <div className="mt-0.5 flex flex-wrap items-center gap-1">
      {entries.map(({ color, amount }) => {
        const isWinner = winningColor === color;
        return (
          <span
            key={color}
            className="inline-flex h-4 items-center gap-1 rounded-full px-1.5 text-[10px] font-semibold tabular-nums"
            style={{
              background: CHIP_COLOR[color].bg,
              color: CHIP_COLOR[color].text,
              outline: isWinner ? `1px solid ${CHIP_COLOR[color].outline}` : 'none',
            }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: CHIP_COLOR[color].dot }}
              aria-hidden
            />
            {formatCC(amount)}
          </span>
        );
      })}
    </div>
  );
}

const CHIP_COLOR: Record<RouletteColor, { bg: string; text: string; dot: string; outline: string }> = {
  red: {
    bg: 'color-mix(in oklab, var(--color-system-red) 18%, transparent)',
    text: 'var(--color-system-red)',
    dot: 'var(--color-system-red)',
    outline: 'var(--color-system-red)',
  },
  black: {
    bg: 'color-mix(in oklab, var(--color-label-primary) 14%, transparent)',
    text: 'var(--color-label-primary)',
    dot: 'var(--color-label-primary)',
    outline: 'var(--color-label-primary)',
  },
  green: {
    bg: 'color-mix(in oklab, var(--color-system-green) 18%, transparent)',
    text: 'var(--color-system-green)',
    dot: 'var(--color-system-green)',
    outline: 'var(--color-system-green)',
  },
};
