'use client';

import { useEffect, useState } from 'react';
import { Activity, Crown, Flame, RefreshCcw, TrendingDown, TrendingUp, Trophy } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Button } from '@/components/ui/button';
import { useWheelStats } from '@/lib/wheel-stats';
import { formatCC } from '@/lib/format';

export function PersonalStats() {
  const [mounted, setMounted] = useState(false);
  const stats = useWheelStats();

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  const wagered = BigInt(stats.lifetimeWageredCC);
  const payout = BigInt(stats.lifetimePayoutCC);
  const net = payout - wagered;
  const winRate =
    stats.lifetimeRounds > 0
      ? (stats.rounds.filter((r) => r.won).length / stats.rounds.length) * 100
      : 0;
  const biggestWin = BigInt(stats.biggestWinCC);

  const cs = stats.longestColorStreakSeen;
  type StreakColor = 'yellow' | 'red' | 'blue' | 'gold';
  const STREAK_COLORS: readonly StreakColor[] = ['yellow', 'red', 'blue', 'gold'];
  const dominant: StreakColor = STREAK_COLORS.reduce<StreakColor>(
    (best, c) => (cs[c] > cs[best] ? c : best),
    'yellow',
  );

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
            if (confirm('Wheel istatistiklerini sıfırla?')) stats.reset();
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
          icon={<Crown className="h-3.5 w-3.5 text-[#ffc857]" aria-hidden />}
          label="Altın görülen"
          value={stats.goldHits.toString()}
        />
        <StatTile
          icon={<Activity className="h-3.5 w-3.5 text-[color:var(--color-label-secondary)]" aria-hidden />}
          label="Toplam round"
          value={stats.lifetimeRounds.toString()}
        />
        <StatTile
          label="Kazanma oranı"
          value={stats.lifetimeRounds > 0 ? `${winRate.toFixed(0)}%` : '—'}
        />
        <StatTile
          icon={<Flame className="h-3.5 w-3.5 text-[color:var(--color-system-orange)]" aria-hidden />}
          label="En uzun seri"
          value={`${dominant} · ${cs[dominant]}`}
        />
        <StatTile
          icon={<TrendingDown className="h-3.5 w-3.5 text-[color:var(--color-label-tertiary)]" aria-hidden />}
          label="Şuanki / Zirve"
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
