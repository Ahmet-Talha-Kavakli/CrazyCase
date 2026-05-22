'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Flame, ArrowRight } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCC } from '@/lib/format';

interface BigWin {
  id: string;
  playerId: string;
  username: string;
  gameType: string;
  outcomeLabel: string;
  multiplier?: number;
  netCC: string;
  payoutCC: string;
  timestamp: number;
}

const GAME_LABEL: Record<string, string> = {
  'case-opening': 'Case Opening',
  crash: 'Crash',
  roulette: 'Roulette',
  mines: 'Mines',
  coinflip: 'Coinflip',
  plinko: 'Plinko',
  dice: 'Dice',
  tower: 'Tower',
  wheel: 'Wheel',
};

export function RecentBigWins() {
  const [wins, setWins] = useState<BigWin[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const response = await fetch('/api/live-drops?limit=8');
        if (!response.ok) return;
        const data = (await response.json()) as { drops: BigWin[] };
        if (!cancelled) {
          const sorted = data.drops
            .slice()
            .sort((a, b) => (BigInt(b.netCC) > BigInt(a.netCC) ? 1 : -1))
            .slice(0, 6);
          setWins(sorted);
        }
      } catch {
        // transient
      }
    };
    void tick();
    const id = setInterval(tick, 5000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-system-orange)]">
            <Flame className="h-3.5 w-3.5" aria-hidden />
            Sıcak kazançlar
          </div>
          <Heading level="title-2" as="h2" className="mt-1">
            Son büyük drop'lar
          </Heading>
        </div>
        <Link
          href="/leaderboards"
          className="inline-flex items-center gap-1 text-sm text-[color:var(--color-label-secondary)] hover:text-[color:var(--color-label-primary)]"
        >
          Liderlik tablosu
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>

      {wins === null ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : wins.length === 0 ? (
        <Card variant="outlined" padding="xl" radius="lg" className="border-dashed text-center">
          <Text>Henüz kazanç yok — ilk olmak için bir oyun aç.</Text>
        </Card>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {wins.map((win) => (
            <li key={win.id}>
              <Link href={`/games/${win.gameType}`} className="block h-full">
                <Card variant="solid" padding="md" radius="md" interactive className="group h-full text-center">
                  <Avatar seed={win.playerId} name={win.username} size={40} className="mx-auto" />
                  <Text variant="caption" as="div" className="mt-2 truncate font-medium text-[color:var(--color-label-primary)]">
                    {win.username}
                  </Text>
                  <Badge size="xs" tone="neutral" className="mt-1">
                    {GAME_LABEL[win.gameType] ?? win.gameType}
                  </Badge>
                  <div className="mt-2 truncate text-[11px] text-[color:var(--color-label-tertiary)]">
                    {win.outcomeLabel}
                  </div>
                  <div className="mt-1 text-[13px] font-semibold tabular-nums text-[color:var(--color-system-green)]">
                    +{formatCC(BigInt(win.netCC))} CC
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
