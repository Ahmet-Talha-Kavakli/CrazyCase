'use client';

import { useEffect, useState } from 'react';
import { Award, Flame, RefreshCcw, Sparkles, TrendingUp, Trophy } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Button } from '@/components/ui/button';
import { useSlotStats } from '@/lib/slot-stats';
import { formatCC } from '@/lib/format';
import { SymbolTile, SYMBOL_LABEL } from './symbol-tile';

export function PersonalStats() {
  const [mounted, setMounted] = useState(false);
  const stats = useSlotStats();

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  const wagered = BigInt(stats.lifetimeWageredCC);
  const payout = BigInt(stats.lifetimePayoutCC);
  const net = payout - wagered;
  const winCount = stats.rounds.filter(
    (r) => BigInt(r.payoutCC) > BigInt(r.betCC),
  ).length;
  const winRate = stats.rounds.length > 0 ? (winCount / stats.rounds.length) * 100 : 0;
  const biggestWin = BigInt(stats.biggestWinCC);

  return (
    <Card variant="solid" padding="md" radius="lg">
      <div className="mb-3 flex items-center justify-between">
        <Heading level="headline" as="h3">
          Senin istatistiklerin
        </Heading>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            if (confirm('Slot istatistiklerini sıfırla?')) stats.reset();
          }}
          aria-label="Sıfırla"
          className="-mr-2"
        >
          <RefreshCcw className="h-3.5 w-3.5" aria-hidden />
        </Button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <StatTile
          icon={<TrendingUp className="h-3.5 w-3.5 text-[color:var(--color-system-green)]" aria-hidden />}
          label="Net P/L"
          value={`${net >= 0n ? '+' : ''}${formatCC(net)} CC`}
          accentClass={
            net >= 0n
              ? 'text-[color:var(--color-system-green)]'
              : 'text-[color:var(--color-system-red)]'
          }
        />
        <StatTile
          icon={<Trophy className="h-3.5 w-3.5 text-[color:var(--color-accent)]" aria-hidden />}
          label="En büyük kazanç"
          value={biggestWin > 0n ? `+${formatCC(biggestWin)} CC` : '—'}
        />
        <StatTile
          icon={<Award className="h-3.5 w-3.5 text-[color:var(--color-system-yellow)]" aria-hidden />}
          label="Zirve çarpan"
          value={
            stats.biggestMultiplier > 0
              ? `${stats.biggestMultiplier.toLocaleString('en-US')}×`
              : '—'
          }
        />
        <StatTile label="Toplam spin" value={stats.lifetimeRounds.toString()} />
        <StatTile
          label="Kazanma oranı"
          value={stats.lifetimeRounds > 0 ? `${winRate.toFixed(0)}%` : '—'}
        />
        <StatTile
          icon={<Flame className="h-3.5 w-3.5 text-[color:var(--color-system-orange)]" aria-hidden />}
          label="Seri · Zirve"
          value={`${stats.currentStreak} / ${stats.highestStreak}`}
        />
        <div className="col-span-3 flex items-center gap-3 rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)] px-2.5 py-2.5">
          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
            <Sparkles className="h-3.5 w-3.5 text-[color:var(--color-accent)]" aria-hidden />
            En iyi sembol
          </div>
          {stats.bestSymbol !== null ? (
            <div className="ml-auto flex items-center gap-2">
              <span className="text-[12px] text-[color:var(--color-label-secondary)]">
                {SYMBOL_LABEL[stats.bestSymbol]}
              </span>
              <div className="h-8 w-8">
                <SymbolTile symbol={stats.bestSymbol} size="sm" />
              </div>
            </div>
          ) : (
            <span className="ml-auto text-[12px] text-[color:var(--color-label-tertiary)]">—</span>
          )}
        </div>
      </div>
    </Card>
  );
}

function StatTile({
  icon,
  label,
  value,
  accentClass,
  spanFull,
}: {
  icon?: React.ReactNode;
  label: string;
  value: string;
  accentClass?: string;
  spanFull?: boolean;
}) {
  return (
    <div
      className={`rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)] px-2.5 py-2 ${spanFull === true ? 'col-span-3' : ''}`}
    >
      <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {icon}
        {label}
      </div>
      <Text
        variant="callout"
        as="span"
        className={`mt-0.5 block truncate font-semibold tabular-nums ${accentClass ?? 'text-[color:var(--color-label-primary)]'}`}
      >
        {value}
      </Text>
    </div>
  );
}
