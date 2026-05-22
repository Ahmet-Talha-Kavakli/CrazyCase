'use client';

import { useMemo } from 'react';
import { Sparkles } from 'lucide-react';
import type { SkinRarity } from '@crazycase/core';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { RarityBadge } from '@/components/skin';
import { SkinThumbnail } from '@/components/skin/skin-thumbnail';
import { ccToUsd, formatCC, rarityColor, rarityLabel } from '@/lib/format';
import type { SerialisedSkin } from './contracts-room';

interface Props {
  targetRarity: SkinRarity | null;
  pool: SerialisedSkin[];
  inputTotalCC: bigint;
}

export function TargetPreview({ targetRarity, pool, inputTotalCC }: Props) {
  const stats = useMemo(() => {
    if (pool.length === 0) {
      return { min: 0n, max: 0n, avg: 0n };
    }
    let min = BigInt(pool[0]!.priceCC);
    let max = min;
    let sum = 0n;
    for (const s of pool) {
      const p = BigInt(s.priceCC);
      if (p < min) min = p;
      if (p > max) max = p;
      sum += p;
    }
    const avg = sum / BigInt(pool.length);
    return { min, max, avg };
  }, [pool]);

  if (targetRarity === null) {
    return (
      <Card variant="tertiary" padding="md" radius="md" className="text-center">
        <Text variant="footnote">
          Hedef tier&apos;ı görmek için bir kaynak nadirliği seç.
        </Text>
      </Card>
    );
  }

  const color = rarityColor(targetRarity);
  const evHint =
    inputTotalCC > 0n && stats.avg > 0n
      ? Number(stats.avg) / Number(inputTotalCC / 10n || 1n)
      : null;

  return (
    <Card
      variant="solid"
      padding="md"
      radius="lg"
      className="border-[color:var(--rarity-color)]"
      style={
        {
          '--rarity-color': color,
        } as React.CSSProperties
      }
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles
            className="h-4 w-4"
            style={{ color }}
            aria-hidden
          />
          <Heading level="headline" as="h3">
            Hedef tier · {rarityLabel(targetRarity)}
          </Heading>
        </div>
        <RarityBadge rarity={targetRarity} size="sm" />
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        <PriceTile label="Min" value={stats.min} />
        <PriceTile label="Ortalama" value={stats.avg} accent={color} />
        <PriceTile label="Maks" value={stats.max} />
      </div>

      {evHint !== null && (
        <div className="mt-2 text-center text-[11px] text-[color:var(--color-label-tertiary)]">
          Girdi ortalaması başına ~
          <span
            className="font-semibold tabular-nums"
            style={{
              color: evHint >= 1 ? 'var(--color-system-green)' : 'var(--color-system-orange)',
            }}
          >
            {evHint.toFixed(2)}×
          </span>{' '}
          beklenen çıktı
        </div>
      )}

      <Text variant="footnote" className="mt-3">
        Olası drop&apos;lar ({pool.length})
      </Text>
      <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {pool.map((skin) => (
          <li key={skin.id}>
            <PoolTile skin={skin} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function PriceTile({
  label,
  value,
  accent,
}: {
  label: string;
  value: bigint;
  accent?: string;
}) {
  return (
    <div className="rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)] px-2 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {label}
      </div>
      <div
        className="mt-0.5 text-[13px] font-semibold tabular-nums"
        style={{ color: accent ?? 'var(--color-label-primary)' }}
      >
        {formatCC(value)}
      </div>
      <div className="text-[10px] tabular-nums text-[color:var(--color-label-tertiary)]">
        {ccToUsd(value)}
      </div>
    </div>
  );
}

function PoolTile({ skin }: { skin: SerialisedSkin }) {
  const price = BigInt(skin.priceCC);
  return (
    <div className="rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)] p-1.5">
      <SkinThumbnail skin={skin} size="xs" />
      <div className="mt-1 truncate text-[10px] font-medium text-[color:var(--color-label-primary)]">
        {skin.name}
      </div>
      <div className="text-[10px] tabular-nums text-[color:var(--color-label-tertiary)]">
        {formatCC(price)} CC
      </div>
    </div>
  );
}
