'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, Crown, Trophy } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCC } from '@/lib/format';

interface LeaderboardEntry {
  playerId: string;
  username: string;
  totalNetCC: string;
  rounds: number;
  biggestWinCC: string;
  biggestMultiplier: number | null;
  lastWinAt: number;
}

export function LeaderboardPreview() {
  const [data, setData] = useState<LeaderboardEntry[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const response = await fetch('/api/leaderboards?window=24h&limit=5');
        if (!response.ok) return;
        const json = (await response.json()) as { byNet: LeaderboardEntry[] };
        if (!cancelled) setData(json.byNet);
      } catch {
        // transient
      }
    };
    void tick();
    const id = setInterval(tick, 8000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-system-yellow)]">
            <Trophy className="h-3.5 w-3.5" aria-hidden />
            Son 24 saat
          </div>
          <Heading level="title-2" as="h2" className="mt-1">
            Liderlik
          </Heading>
        </div>
        <Link
          href="/leaderboards"
          className="inline-flex items-center gap-1 text-sm text-[color:var(--color-label-secondary)] hover:text-[color:var(--color-label-primary)]"
        >
          Tümünü gör
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>

      {data === null ? (
        <Card variant="solid" padding="md" radius="lg" className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </Card>
      ) : data.length === 0 ? (
        <Card variant="outlined" padding="xl" radius="lg" className="border-dashed text-center">
          <Text>Son 24 saatte kazanç olmadı.</Text>
        </Card>
      ) : (
        <Card variant="solid" padding="none" radius="lg" className="overflow-hidden">
          <ul>
            {data.map((entry, i) => (
              <li
                key={entry.playerId}
                className="flex items-center gap-3 border-b border-[color:var(--color-separator)] px-4 py-3 last:border-b-0"
              >
                <span
                  className={
                    i === 0
                      ? 'flex h-7 w-7 items-center justify-center rounded-full bg-[color:var(--color-system-yellow)]/20 text-[color:var(--color-system-yellow)]'
                      : 'flex h-7 w-7 items-center justify-center rounded-full bg-[color:var(--color-surface-tertiary)] text-[11px] font-semibold tabular-nums text-[color:var(--color-label-tertiary)]'
                  }
                >
                  {i === 0 ? <Crown className="h-3.5 w-3.5" aria-hidden /> : i + 1}
                </span>
                <Avatar seed={entry.playerId} name={entry.username} size={32} />
                <div className="min-w-0 flex-1">
                  <Text variant="callout" as="span" className="block truncate font-medium">
                    {entry.username}
                  </Text>
                  <Text variant="caption" as="span" className="tabular-nums">
                    {entry.rounds} kazanç
                  </Text>
                </div>
                <Text
                  variant="callout"
                  as="span"
                  className="font-semibold tabular-nums text-[color:var(--color-system-green)]"
                >
                  +{formatCC(BigInt(entry.totalNetCC))} CC
                </Text>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}
