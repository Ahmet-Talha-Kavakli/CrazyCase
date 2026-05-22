'use client';

import { useEffect, useState } from 'react';
import { Crown, Medal, TrendingUp, Trophy } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@crazycase/ui/lib/cn';
import { formatCC } from '@/lib/format';
import { GAMES, PLAYABLE_GAMES } from '@/lib/games';

interface AggregatedPlayer {
  playerId: string;
  username: string;
  totalNetCC: string;
  rounds: number;
  biggestWinCC: string;
  biggestMultiplier: number | null;
  lastWinAt: number;
}

interface MultiplierDrop {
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

type Window = '1h' | '24h' | '7d';

export function LeaderboardView() {
  const [window, setWindow] = useState<Window>('24h');
  const [game, setGame] = useState<string>('all');
  const [data, setData] = useState<{ byNet: AggregatedPlayer[]; byMultiplier: MultiplierDrop[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const qs = new URLSearchParams({ window, limit: '20' });
        if (game !== 'all') qs.set('game', game);
        const response = await fetch(`/api/leaderboards?${qs.toString()}`);
        if (!response.ok) return;
        const json = (await response.json()) as { byNet: AggregatedPlayer[]; byMultiplier: MultiplierDrop[] };
        if (!cancelled) setData(json);
      } catch {
        // transient
      }
    };
    void tick();
    const id = setInterval(tick, 4000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [window, game]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs<Window>
          value={window}
          onChange={setWindow}
          options={[
            { value: '1h', label: 'Son 1 sa' },
            { value: '24h', label: '24 sa' },
            { value: '7d', label: '7 gün' },
          ]}
        />
        <Tabs<string>
          value={game}
          onChange={setGame}
          options={[{ value: 'all', label: 'Tümü' }, ...PLAYABLE_GAMES.map((g) => ({ value: g.slug, label: g.name }))]}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <SectionHeader icon={<Trophy className="h-4 w-4" aria-hidden />} title="En çok kazananlar" />
          {data === null ? (
            <ListSkeleton />
          ) : data.byNet.length === 0 ? (
            <EmptyCard label="Bu pencere için kazanç yok." />
          ) : (
            <Card variant="solid" padding="none" radius="lg" className="overflow-hidden">
              <ul>
                {data.byNet.map((p, i) => (
                  <LeaderRow key={p.playerId} rank={i + 1} player={p} />
                ))}
              </ul>
            </Card>
          )}
        </section>

        <section>
          <SectionHeader icon={<TrendingUp className="h-4 w-4" aria-hidden />} title="En yüksek çarpanlar" />
          {data === null ? (
            <ListSkeleton />
          ) : data.byMultiplier.length === 0 ? (
            <EmptyCard label="Bu pencere için çarpan kaydı yok." />
          ) : (
            <Card variant="solid" padding="none" radius="lg" className="overflow-hidden">
              <ul>
                {data.byMultiplier.map((drop, i) => (
                  <MultiplierRow key={drop.id} rank={i + 1} drop={drop} />
                ))}
              </ul>
            </Card>
          )}
        </section>
      </div>
    </div>
  );
}

function SectionHeader({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <span className="flex h-7 w-7 items-center justify-center rounded-[--radius-sm] bg-[color:var(--color-accent)]/15 text-[color:var(--color-accent)]">
        {icon}
      </span>
      <Heading level="title-3" as="h2">
        {title}
      </Heading>
    </div>
  );
}

function Tabs<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] p-1">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={cn(
            'rounded-[--radius-sm] px-2.5 py-1.5 text-[12px] font-medium transition',
            value === opt.value
              ? 'bg-[color:var(--color-surface-tertiary)] text-[color:var(--color-label-primary)] shadow-[var(--shadow-sm)]'
              : 'text-[color:var(--color-label-secondary)] hover:text-[color:var(--color-label-primary)]',
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function LeaderRow({ rank, player }: { rank: number; player: AggregatedPlayer }) {
  const net = BigInt(player.totalNetCC);
  return (
    <li className="flex items-center gap-3 border-b border-[color:var(--color-separator)] px-4 py-3 last:border-b-0">
      <RankBadge rank={rank} />
      <Avatar seed={player.playerId} name={player.username} size={32} />
      <div className="min-w-0 flex-1">
        <Text variant="callout" as="span" className="block truncate font-medium">
          {player.username}
        </Text>
        <Text variant="caption" as="span" className="tabular-nums">
          {player.rounds} kazanç · en büyük {formatCC(BigInt(player.biggestWinCC))} CC
          {player.biggestMultiplier !== null && ` · ${player.biggestMultiplier.toFixed(2)}× peak`}
        </Text>
      </div>
      <div className="text-right">
        <Text variant="callout" as="span" className="font-semibold tabular-nums text-[color:var(--color-system-green)]">
          +{formatCC(net)} CC
        </Text>
      </div>
    </li>
  );
}

function MultiplierRow({ rank, drop }: { rank: number; drop: MultiplierDrop }) {
  const gameMeta = GAMES.find((g) => g.slug === drop.gameType);
  return (
    <li className="flex items-center gap-3 border-b border-[color:var(--color-separator)] px-4 py-3 last:border-b-0">
      <RankBadge rank={rank} />
      <Avatar seed={drop.playerId} name={drop.username} size={32} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <Text variant="callout" as="span" className="truncate font-medium">
            {drop.username}
          </Text>
          {gameMeta !== undefined && (
            <Badge size="xs" tone="neutral">
              {gameMeta.name}
            </Badge>
          )}
        </div>
        <Text variant="caption" as="span">
          {drop.outcomeLabel}
        </Text>
      </div>
      <div className="text-right">
        <Text variant="callout" as="span" className="font-semibold tabular-nums text-[color:var(--color-accent)]">
          {drop.multiplier?.toFixed(2)}×
        </Text>
        <Text variant="caption" as="span" className="block tabular-nums">
          +{formatCC(BigInt(drop.netCC))} CC
        </Text>
      </div>
    </li>
  );
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[color:var(--color-system-yellow)]/20 text-[color:var(--color-system-yellow)]">
        <Crown className="h-3.5 w-3.5" aria-hidden />
      </span>
    );
  }
  if (rank <= 3) {
    return (
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[color:var(--color-label-tertiary)]/15 text-[color:var(--color-label-secondary)]">
        <Medal className="h-3.5 w-3.5" aria-hidden />
      </span>
    );
  }
  return (
    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[color:var(--color-surface-tertiary)] text-[11px] font-semibold tabular-nums text-[color:var(--color-label-tertiary)]">
      {rank}
    </span>
  );
}

function ListSkeleton() {
  return (
    <Card variant="solid" padding="md" radius="lg" className="space-y-2">
      {Array.from({ length: 5 }).map((_, i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </Card>
  );
}

function EmptyCard({ label }: { label: string }) {
  return (
    <Card variant="outlined" padding="xl" radius="lg" className="border-dashed text-center">
      <Text>{label}</Text>
    </Card>
  );
}
