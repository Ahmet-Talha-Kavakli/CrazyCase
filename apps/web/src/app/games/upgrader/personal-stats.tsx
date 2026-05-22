'use client';

import { useEffect, useState } from 'react';
import { Award, Flame, RefreshCcw, Sparkles, TrendingUp, Trophy } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Button } from '@/components/ui/button';
import { useUpgraderStats } from '@/lib/upgrader-stats';
import { formatCC } from '@/lib/format';

export function PersonalStats() {
  const [mounted, setMounted] = useState(false);
  const stats = useUpgraderStats();

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  const successRate =
    stats.lifetimeRounds > 0
      ? (stats.lifetimeSuccesses / stats.lifetimeRounds) * 100
      : 0;
  const biggestJump = BigInt(stats.biggestJumpCC);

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
            if (confirm('Upgrader istatistiklerini sıfırla?')) stats.reset();
          }}
          aria-label="Sıfırla"
          className="-mr-2"
        >
          <RefreshCcw className="h-3.5 w-3.5" aria-hidden />
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <StatTile
          icon={
            <TrendingUp
              className="h-3.5 w-3.5 text-[color:var(--color-system-green)]"
              aria-hidden
            />
          }
          label="Başarı oranı"
          value={stats.lifetimeRounds > 0 ? `${successRate.toFixed(0)}%` : '—'}
        />
        <StatTile
          icon={
            <Sparkles
              className="h-3.5 w-3.5 text-[color:var(--color-accent)]"
              aria-hidden
            />
          }
          label="Toplam yükseltme"
          value={`${stats.lifetimeSuccesses} / ${stats.lifetimeRounds}`}
        />
        <StatTile
          icon={
            <Trophy
              className="h-3.5 w-3.5 text-[color:var(--color-system-yellow)]"
              aria-hidden
            />
          }
          label="En büyük sıçrama"
          value={
            stats.biggestJumpMultiplier > 0
              ? `${stats.biggestJumpMultiplier.toFixed(2)}×`
              : '—'
          }
        />
        <StatTile
          icon={
            <Award
              className="h-3.5 w-3.5 text-[color:var(--color-system-orange)]"
              aria-hidden
            />
          }
          label="En çok kazanç"
          value={biggestJump > 0n ? `+${formatCC(biggestJump)} CC` : '—'}
        />
        <StatTile
          icon={
            <Flame
              className="h-3.5 w-3.5 text-[color:var(--color-system-red)]"
              aria-hidden
            />
          }
          label="Seri · Zirve"
          value={`${stats.currentStreak} / ${stats.longestStreak}`}
          spanFull
        />
      </div>
    </Card>
  );
}

function StatTile({
  icon,
  label,
  value,
  spanFull,
}: {
  icon?: React.ReactNode;
  label: string;
  value: string;
  spanFull?: boolean;
}) {
  return (
    <div
      className={`rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)] px-2.5 py-2 ${
        spanFull === true ? 'col-span-2' : ''
      }`}
    >
      <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {icon}
        {label}
      </div>
      <Text
        variant="callout"
        as="span"
        className="mt-0.5 block truncate font-semibold tabular-nums text-[color:var(--color-label-primary)]"
      >
        {value}
      </Text>
    </div>
  );
}
