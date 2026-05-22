'use client';

import { Coins, Users } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { cn } from '@crazycase/ui/lib/cn';
import { formatCC } from '@/lib/format';

export interface LiveBettor {
  playerId: string;
  username: string;
  betCC: string;
  autoCashout: number | null;
  cashedOutAt: number | null;
  payoutCC: string;
}

interface Props {
  bettors: LiveBettor[];
  myPlayerId: string | null;
  className?: string;
}

export function LiveBettorsPanel({ bettors, myPlayerId, className }: Props) {
  const sorted = [...bettors].sort((a, b) => {
    if (a.cashedOutAt !== null && b.cashedOutAt !== null) {
      return BigInt(b.payoutCC) > BigInt(a.payoutCC) ? 1 : -1;
    }
    if (a.cashedOutAt !== null) return -1;
    if (b.cashedOutAt !== null) return 1;
    return BigInt(b.betCC) > BigInt(a.betCC) ? 1 : -1;
  });

  const totalCC = bettors.reduce((sum, b) => sum + BigInt(b.betCC), 0n);
  const cashedCount = bettors.filter((b) => b.cashedOutAt !== null).length;

  return (
    <Card variant="solid" padding="none" radius="lg" className={cn('flex flex-col overflow-hidden', className)}>
      <div className="flex items-center justify-between gap-2 border-b border-[color:var(--color-separator)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[color:var(--color-label-secondary)]" aria-hidden />
          <Heading level="headline" as="h3">
            Rush'çılar
          </Heading>
        </div>
        <div className="flex items-center gap-1.5">
          {cashedCount > 0 && (
            <Badge size="xs" tone="accent" className="tabular-nums">
              {cashedCount} çekildi
            </Badge>
          )}
          <Badge size="xs" tone="neutral" className="tabular-nums">
            {bettors.length}
          </Badge>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-b border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)]/50 px-4 py-2">
        <div className="flex items-center gap-1.5">
          <Coins className="h-3.5 w-3.5 text-[color:var(--color-system-orange)]" aria-hidden />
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
            <Text variant="footnote">Bekleyen bahis yok. Bahis penceresi açılınca buraya gelecek.</Text>
          </li>
        ) : (
          sorted.map((bettor) => (
            <BettorRow key={bettor.playerId} bettor={bettor} isMe={bettor.playerId === myPlayerId} />
          ))
        )}
      </ul>
    </Card>
  );
}

function BettorRow({ bettor, isMe }: { bettor: LiveBettor; isMe: boolean }) {
  const bet = BigInt(bettor.betCC);
  const payout = BigInt(bettor.payoutCC);
  const cashed = bettor.cashedOutAt !== null;
  const net = payout - bet;

  return (
    <li
      className={cn(
        'flex items-center gap-3 border-b border-[color:var(--color-separator)] px-3 py-2.5 transition-colors',
        cashed && 'bg-[color:var(--color-system-green)]/5',
        isMe && 'bg-[color:var(--color-system-orange)]/8',
      )}
    >
      <Avatar
        seed={bettor.playerId}
        name={bettor.username}
        size={32}
        ring={cashed ? 'success' : isMe ? 'accent' : 'none'}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <Text
            variant="callout"
            as="span"
            className={cn(
              'truncate font-medium',
              isMe
                ? 'text-[color:var(--color-system-orange)]'
                : 'text-[color:var(--color-label-primary)]',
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
        <Text variant="caption" as="span" className="tabular-nums">
          {formatCC(bet)} CC
          {bettor.autoCashout !== null && (
            <span className="ml-1 text-[color:var(--color-label-tertiary)]">
              → {bettor.autoCashout.toFixed(2)}×
            </span>
          )}
        </Text>
      </div>
      <div className="shrink-0 text-right">
        {cashed ? (
          <>
            <div className="text-[13px] font-semibold tabular-nums text-[color:var(--color-system-green)]">
              {bettor.cashedOutAt!.toFixed(2)}×
            </div>
            <div className="text-[11px] tabular-nums text-[color:var(--color-system-green)]">
              +{formatCC(net)} CC
            </div>
          </>
        ) : (
          <div className="flex h-2 w-2 items-center justify-center">
            <div className="h-1.5 w-1.5 animate-pulse rounded-full bg-[color:var(--color-system-orange)]" />
          </div>
        )}
      </div>
    </li>
  );
}
