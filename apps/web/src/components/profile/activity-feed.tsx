'use client';

import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
import { formatCC, rarityColor, rarityLabel } from '@/lib/format';
import type { ActivityEntry } from '@/lib/profile-derived';

interface Props {
  entries: ActivityEntry[];
}

export function ActivityFeed({ entries }: Props) {
  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between">
        <Heading level="title-3" as="h2">
          Son aktivite
        </Heading>
        <Text variant="caption" as="span" className="uppercase tracking-wider">
          Son {entries.length}
        </Text>
      </div>
      {entries.length === 0 ? (
        <Card variant="outlined" padding="xl" radius="lg" className="border-dashed text-center">
          <Text>Henüz oyun oynamadın. Bir kasa veya Crash dene.</Text>
        </Card>
      ) : (
        <Card variant="solid" padding="none" radius="lg" className="overflow-hidden">
          <ul>
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="flex items-center gap-3 border-b border-[color:var(--color-separator)] px-4 py-3 last:border-b-0"
              >
                <ResultBadge gameType={entry.gameType} netCC={entry.netCC} multiplier={entry.multiplier} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Text variant="callout" as="span" className="truncate font-medium">
                      {entry.resultLabel}
                    </Text>
                    {entry.rarity !== undefined && (
                      <Badge color={rarityColor(entry.rarity)} size="xs">
                        {rarityLabel(entry.rarity)}
                      </Badge>
                    )}
                  </div>
                  <Text variant="caption" as="span">
                    {entry.label} · {timeAgo(entry.endedAt)}
                  </Text>
                </div>
                <div className="text-right">
                  <Text
                    variant="callout"
                    as="span"
                    className={
                      entry.netCC > 0n
                        ? 'font-semibold tabular-nums text-[color:var(--color-system-green)]'
                        : entry.netCC < 0n
                          ? 'font-semibold tabular-nums text-[color:var(--color-system-red)]'
                          : 'font-semibold tabular-nums'
                    }
                  >
                    {entry.netCC > 0n ? '+' : ''}
                    {formatCC(entry.netCC)} CC
                  </Text>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}

function ResultBadge({
  gameType,
  netCC,
  multiplier,
}: {
  gameType: string;
  netCC: bigint;
  multiplier: number | null;
}) {
  const won = netCC > 0n;
  const labelMain = won ? 'W' : netCC < 0n ? 'L' : '·';
  const color = won
    ? 'var(--color-system-green)'
    : netCC < 0n
      ? 'var(--color-system-red)'
      : 'var(--color-label-tertiary)';
  return (
    <div
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[--radius-sm] text-[12px] font-semibold"
      style={{ background: `${color}1a`, color }}
    >
      {multiplier !== null && Number.isFinite(multiplier) && gameType === 'crash'
        ? `${multiplier.toFixed(1)}×`
        : labelMain}
    </div>
  );
}

function timeAgo(ts: number): string {
  const seconds = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (seconds < 60) return `${seconds}sn önce`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}dk önce`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}sa önce`;
  return `${Math.floor(seconds / 86400)}gün önce`;
}
