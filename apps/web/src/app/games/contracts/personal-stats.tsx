'use client';

import { useEffect, useState } from 'react';
import { ArrowUpRight, Flame, RefreshCcw, TrendingUp, Trophy } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Heading, Text } from '@/components/ui/typography';
import { useContractsStats } from '@/lib/contracts-stats';
import { formatCC, rarityColor, rarityLabel } from '@/lib/format';

export function PersonalStats() {
  const [mounted, setMounted] = useState(false);
  const stats = useContractsStats();

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  const input = BigInt(stats.lifetimeInputCC);
  const output = BigInt(stats.lifetimeOutputCC);
  const net = output - input;
  const biggest = BigInt(stats.biggestWinCC);
  const totalUpgrades = Object.values(stats.upgradesBySource).reduce(
    (s, v) => s + (v ?? 0),
    0,
  );
  const topUpgradeTier = Object.entries(stats.upgradesBySource).sort(
    ([, a], [, b]) => (b ?? 0) - (a ?? 0),
  )[0];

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
            if (confirm('Contracts istatistiklerini sıfırla?')) stats.reset();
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
          value={biggest > 0n ? `+${formatCC(biggest)} CC` : '—'}
        />
        <StatTile
          icon={<Flame className="h-3.5 w-3.5 text-[color:var(--color-system-orange)]" aria-hidden />}
          label="Karlı seri · Zirve"
          value={`${stats.currentProfitStreak} / ${stats.longestProfitStreak}`}
        />
        <StatTile label="Toplam sözleşme" value={stats.lifetimeRounds.toString()} />
        <StatTile
          icon={<ArrowUpRight className="h-3.5 w-3.5 text-[color:var(--color-accent)]" aria-hidden />}
          label="Tier yükseltme"
          value={totalUpgrades.toString()}
        />
        <StatTile
          label="En çok yükseltilen"
          value={
            topUpgradeTier !== undefined && (topUpgradeTier[1] ?? 0) > 0
              ? `${rarityLabel(topUpgradeTier[0])} ×${topUpgradeTier[1]}`
              : '—'
          }
          accentClass={
            topUpgradeTier !== undefined && (topUpgradeTier[1] ?? 0) > 0
              ? undefined
              : 'text-[color:var(--color-label-tertiary)]'
          }
          accentColor={
            topUpgradeTier !== undefined && (topUpgradeTier[1] ?? 0) > 0
              ? rarityColor(topUpgradeTier[0])
              : undefined
          }
        />
      </div>

      <Text variant="caption" className="mt-3">
        İstatistikler localStorage&apos;ta tutulur. Tier yükseltme sayısı, kar streak&apos;leri ve
        en yüksek tek seferlik kazanç anlık güncellenir.
      </Text>
    </Card>
  );
}

function StatTile({
  icon,
  label,
  value,
  accentClass,
  accentColor,
}: {
  icon?: React.ReactNode;
  label: string;
  value: string;
  accentClass?: string;
  accentColor?: string;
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
        className={`mt-0.5 block truncate font-semibold tabular-nums ${
          accentClass ?? 'text-[color:var(--color-label-primary)]'
        }`}
        style={accentColor !== undefined ? { color: accentColor } : undefined}
      >
        {value}
      </Text>
    </div>
  );
}
