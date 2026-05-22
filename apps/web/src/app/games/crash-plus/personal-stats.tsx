'use client';

import { useEffect, useState } from 'react';
import { Award, RefreshCcw, TrendingDown, TrendingUp, Trophy, Zap } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Button } from '@/components/ui/button';
import { useCrashPlusStats } from '@/lib/crash-plus-stats';
import { formatCC } from '@/lib/format';

export function PersonalStats() {
  const [mounted, setMounted] = useState(false);
  const stats = useCrashPlusStats();

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  const wagered = BigInt(stats.lifetimeWageredCC);
  const payout = BigInt(stats.lifetimePayoutCC);
  const net = payout - wagered;
  const winRate =
    stats.lifetimeRounds > 0
      ? (stats.rounds.filter((r) => !r.busted).length / stats.rounds.length) * 100
      : 0;
  const biggestWin = BigInt(stats.biggestWinCC);
  const rushRate =
    stats.lifetimeRounds > 0
      ? ((stats.rushedRoundsBet / stats.lifetimeRounds) * 100).toFixed(1)
      : '0';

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
            if (confirm('Crash+ istatistiklerini sıfırla?')) stats.reset();
          }}
          aria-label="Sıfırla"
          className="-mr-2"
        >
          <RefreshCcw className="h-3.5 w-3.5" aria-hidden />
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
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
          icon={<Trophy className="h-3.5 w-3.5 text-[color:var(--color-system-orange)]" aria-hidden />}
          label="En büyük kazanç"
          value={biggestWin > 0n ? `+${formatCC(biggestWin)} CC` : '—'}
        />
        <StatTile
          icon={<Award className="h-3.5 w-3.5 text-[color:var(--color-system-yellow)]" aria-hidden />}
          label="Zirve çarpan"
          value={stats.biggestMultiplier > 0 ? `${stats.biggestMultiplier.toFixed(2)}×` : '—'}
        />
        <StatTile label="Toplam round" value={stats.lifetimeRounds.toString()} />
        <StatTile
          label="Kazanma oranı"
          value={stats.lifetimeRounds > 0 ? `${winRate.toFixed(0)}%` : '—'}
        />
        <StatTile
          icon={<Zap className="h-3.5 w-3.5 text-[color:var(--color-system-red)]" aria-hidden />}
          label="Rush'a yakalandın"
          value={
            stats.lifetimeRounds > 0
              ? `${stats.rushedRoundsBet} · ${rushRate}%`
              : '—'
          }
          accentClass={
            stats.rushedRoundsBet > 0 ? 'text-[color:var(--color-system-red)]' : undefined
          }
        />
        <StatTile
          icon={<TrendingDown className="h-3.5 w-3.5 text-[color:var(--color-label-tertiary)]" aria-hidden />}
          label="Şuanki seri"
          value={`${stats.currentStreak} / ${stats.highestStreak}`}
        />
      </div>
    </Card>
  );
}

function StatTile({
  icon,
  label,
  value,
  accentClass,
}: {
  icon?: React.ReactNode;
  label: string;
  value: string;
  accentClass?: string;
}) {
  return (
    <div className="rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)] px-2.5 py-2">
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
