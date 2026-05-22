'use client';

import { Users } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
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
}

export function LiveBettorsPanel({ bettors, myPlayerId }: Props) {
  const sorted = [...bettors].sort((a, b) => {
    // Highest payout first when both cashed, else by bet size desc.
    if (a.cashedOutAt !== null && b.cashedOutAt !== null) {
      return BigInt(b.payoutCC) > BigInt(a.payoutCC) ? 1 : -1;
    }
    if (a.cashedOutAt !== null) return -1;
    if (b.cashedOutAt !== null) return 1;
    return BigInt(b.betCC) > BigInt(a.betCC) ? 1 : -1;
  });

  const totalCC = bettors.reduce((sum, b) => sum + BigInt(b.betCC), 0n);

  return (
    <Card variant="solid" padding="none" radius="lg" className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-[color:var(--color-separator)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[color:var(--color-label-secondary)]" aria-hidden />
          <Heading level="headline" as="h3">
            Bahis yapanlar
          </Heading>
        </div>
        <Badge size="sm" tone="neutral" className="tabular-nums">
          {bettors.length}
        </Badge>
      </div>

      <div className="flex items-center justify-between gap-2 border-b border-[color:var(--color-separator)] px-4 py-2 text-[12px]">
        <Text variant="caption" as="span" className="uppercase tracking-wider">
          Toplam pot
        </Text>
        <span className="font-semibold tabular-nums text-[color:var(--color-label-primary)]">
          {formatCC(totalCC)} CC
        </span>
      </div>

      <ul className="flex-1 overflow-y-auto">
        {sorted.length === 0 ? (
          <li className="px-4 py-8 text-center">
            <Text variant="footnote">Henüz bahis yok. Bahis penceresi açılınca buraya gelecek.</Text>
          </li>
        ) : (
          sorted.map((bettor) => <BettorRow key={bettor.playerId} bettor={bettor} isMe={bettor.playerId === myPlayerId} />)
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
        'flex items-center justify-between gap-3 border-b border-[color:var(--color-separator)] px-4 py-2.5',
        isMe && 'bg-[color:var(--color-accent)]/8',
      )}
    >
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
        <Text variant="caption" as="span" className="tabular-nums">
          {formatCC(bet)} CC
          {bettor.autoCashout !== null && (
            <span className="ml-1 text-[color:var(--color-label-tertiary)]">
              → {bettor.autoCashout.toFixed(2)}×
            </span>
          )}
        </Text>
      </div>
      <div className="text-right">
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
          <Badge size="xs" tone="neutral">
            Aktif
          </Badge>
        )}
      </div>
    </li>
  );
}
