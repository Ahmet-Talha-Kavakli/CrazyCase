'use client';

import Link from 'next/link';
import { ArrowRight, Box, TrendingUp } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
import { formatCC, ccToUsd } from '@/lib/format';
import type { GameStats } from '@/lib/profile-derived';

interface Props {
  byGame: {
    'case-opening': GameStats;
    crash: GameStats;
  };
}

const GAME_META = [
  { slug: 'case-opening', name: 'Case Opening', icon: Box, accent: 'var(--color-accent)' },
  { slug: 'crash', name: 'Crash', icon: TrendingUp, accent: 'var(--color-system-green)' },
] as const;

export function GameStatsGrid({ byGame }: Props) {
  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between">
        <Heading level="title-3" as="h2">
          Oyun bazında istatistik
        </Heading>
        <Text variant="caption" as="span" className="uppercase tracking-wider">
          Tüm zamanlar
        </Text>
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {GAME_META.map((meta) => {
          const stats = byGame[meta.slug as keyof typeof byGame];
          return (
            <li key={meta.slug}>
              <Link href={`/games/${meta.slug}`} className="block">
                <Card variant="solid" padding="md" radius="lg" interactive className="group h-full">
                  <div className="mb-3 flex items-start justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="flex h-9 w-9 items-center justify-center rounded-[--radius-md]"
                        style={{ background: `${meta.accent}1a`, color: meta.accent }}
                      >
                        <meta.icon className="h-4 w-4" aria-hidden />
                      </span>
                      <Heading level="headline" as="h3">
                        {meta.name}
                      </Heading>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 text-[color:var(--color-label-tertiary)] transition group-hover:translate-x-0.5 group-hover:text-[color:var(--color-accent)]"
                      aria-hidden
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <Cell label="Round" value={stats.rounds.toString()} />
                    <Cell label="Net" value={`${stats.netCC >= 0n ? '+' : ''}${formatCC(stats.netCC)} CC`} accent={stats.netCC >= 0n ? 'green' : 'red'} />
                    <Cell label="Bahis" value={`${formatCC(stats.wageredCC)} CC`} muted />
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[12px]">
                    <Text variant="footnote" as="span">
                      En büyük kazanç:
                      <span className="ml-1 font-medium text-[color:var(--color-label-primary)]">
                        {stats.biggestWinCC > 0n ? `${formatCC(stats.biggestWinCC)} CC` : '—'}
                      </span>
                    </Text>
                    {stats.biggestMultiplier > 0 && (
                      <Badge size="xs" tone="accent">
                        {stats.biggestMultiplier.toFixed(2)}× peak
                      </Badge>
                    )}
                  </div>

                  {stats.payoutCC > 0n && (
                    <Text variant="caption" as="div" className="mt-1 tabular-nums">
                      ≈ {ccToUsd(stats.payoutCC)} kazanç
                    </Text>
                  )}
                </Card>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Cell({
  label,
  value,
  accent,
  muted,
}: {
  label: string;
  value: string;
  accent?: 'green' | 'red';
  muted?: boolean;
}) {
  const cls =
    accent === 'green'
      ? 'text-[color:var(--color-system-green)]'
      : accent === 'red'
        ? 'text-[color:var(--color-system-red)]'
        : muted === true
          ? 'text-[color:var(--color-label-secondary)]'
          : 'text-[color:var(--color-label-primary)]';
  return (
    <div className="rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)] px-2 py-1.5">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {label}
      </div>
      <div className={`mt-0.5 text-[13px] font-semibold tabular-nums ${cls}`}>{value}</div>
    </div>
  );
}
