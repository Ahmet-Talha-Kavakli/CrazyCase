'use client';

import { useMemo } from 'react';
import { Check, Inbox } from 'lucide-react';
import type { SkinRarity } from '@crazycase/core';
import { cn } from '@crazycase/ui/lib/cn';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/typography';
import { RarityBadge } from '@/components/skin';
import { SkinThumbnail } from '@/components/skin/skin-thumbnail';
import type { InventoryItem } from '@/lib/store';
import { ccToUsd, formatCC, rarityColor, rarityLabel } from '@/lib/format';
import { CONTRACT_INPUT_COUNT } from './constants';

interface Props {
  inventory: InventoryItem[];
  /** Rarities that can be contracted (have a tier above). */
  contractableRarities: readonly SkinRarity[];
  selectedRarity: SkinRarity | null;
  onRarityChange: (rarity: SkinRarity | null) => void;
  selectedIds: Set<string>;
  onToggle: (instanceId: string) => void;
}

export function SourceSelector({
  inventory,
  contractableRarities,
  selectedRarity,
  onRarityChange,
  selectedIds,
  onToggle,
}: Props) {
  /** Grouped inventory keyed by rarity, only including contractable tiers. */
  const grouped = useMemo(() => {
    const out = new Map<SkinRarity, InventoryItem[]>();
    for (const item of inventory) {
      const r = item.skin.rarity;
      if (!contractableRarities.includes(r)) continue;
      const arr = out.get(r) ?? [];
      arr.push(item);
      out.set(r, arr);
    }
    return out;
  }, [inventory, contractableRarities]);

  const orderedRarities = contractableRarities.filter((r) => (grouped.get(r)?.length ?? 0) > 0);

  if (orderedRarities.length === 0) {
    return (
      <Card variant="tertiary" padding="lg" radius="lg" className="text-center">
        <Inbox
          className="mx-auto mb-3 h-8 w-8 text-[color:var(--color-label-tertiary)]"
          aria-hidden
        />
        <Text variant="callout" className="font-medium text-[color:var(--color-label-primary)]">
          Sözleşmeye uygun skin yok
        </Text>
        <Text variant="footnote" className="mt-1">
          Kontrat için aynı nadirlik tier&apos;ından 10 skin gerekiyor. Önce kasa aç veya
          oyunlardan kazan.
        </Text>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {orderedRarities.map((r) => {
          const count = grouped.get(r)?.length ?? 0;
          const isActive = selectedRarity === r;
          const color = rarityColor(r);
          return (
            <button
              key={r}
              type="button"
              onClick={() => onRarityChange(isActive ? null : r)}
              className={cn(
                'inline-flex items-center gap-2 rounded-[--radius-md] border px-3 py-1.5 text-[12px] font-semibold uppercase tracking-wider transition',
                isActive
                  ? 'shadow-[0_0_24px_var(--tier-glow)]'
                  : 'hover:scale-[1.03]',
              )}
              style={
                {
                  borderColor: isActive ? color : `${color}55`,
                  backgroundColor: isActive ? `${color}26` : `${color}10`,
                  color,
                  '--tier-glow': `${color}55`,
                } as React.CSSProperties
              }
            >
              {rarityLabel(r)}
              <span
                className="inline-flex h-4 min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] tabular-nums"
                style={{
                  backgroundColor: `${color}40`,
                  color,
                }}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {selectedRarity !== null && (
        <SkinGrid
          items={grouped.get(selectedRarity) ?? []}
          selectedIds={selectedIds}
          onToggle={onToggle}
        />
      )}

      {selectedRarity === null && (
        <Card variant="tertiary" padding="md" radius="md" className="text-center">
          <Text variant="footnote">
            Üstte bir nadirlik seç. {CONTRACT_INPUT_COUNT} adet seçince &quot;Sözleşme
            oluştur&quot; aktifleşir.
          </Text>
        </Card>
      )}
    </div>
  );
}

function SkinGrid({
  items,
  selectedIds,
  onToggle,
}: {
  items: InventoryItem[];
  selectedIds: Set<string>;
  onToggle: (instanceId: string) => void;
}) {
  const reachedLimit = selectedIds.size >= CONTRACT_INPUT_COUNT;

  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
      {items.map((item) => {
        const selected = selectedIds.has(item.instanceId);
        const disabled = !selected && reachedLimit;
        return (
          <li key={item.instanceId}>
            <SourceTile
              item={item}
              selected={selected}
              disabled={disabled}
              onToggle={() => onToggle(item.instanceId)}
            />
          </li>
        );
      })}
    </ul>
  );
}

function SourceTile({
  item,
  selected,
  disabled,
  onToggle,
}: {
  item: InventoryItem;
  selected: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const color = rarityColor(item.skin.rarity);
  const price = item.skin.priceCC;
  return (
    <button
      type="button"
      onClick={() => {
        if (!disabled) onToggle();
      }}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        'group relative w-full overflow-hidden rounded-[--radius-md] border bg-[color:var(--color-surface-tertiary)] p-2 text-left transition',
        selected
          ? 'border-[color:var(--rarity-color)] shadow-[0_0_24px_var(--rarity-glow)]'
          : 'border-[color:var(--color-separator)] hover:border-[color:var(--rarity-color)]',
        disabled && 'cursor-not-allowed opacity-40',
      )}
      style={
        {
          '--rarity-color': color,
          '--rarity-glow': `${color}55`,
        } as React.CSSProperties
      }
    >
      <SkinThumbnail skin={item.skin} size="xs" />
      {selected && (
        <div
          className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full text-white shadow-md"
          style={{ backgroundColor: color }}
        >
          <Check className="h-3 w-3" aria-hidden />
        </div>
      )}
      <div className="mt-2 space-y-0.5">
        <RarityBadge rarity={item.skin.rarity} size="xs" />
        <div className="truncate text-[11px] font-medium text-[color:var(--color-label-primary)]">
          {item.skin.name}
        </div>
        <div className="flex items-baseline justify-between text-[10px]">
          <span className="font-semibold tabular-nums text-[color:var(--color-label-primary)]">
            {formatCC(price)} CC
          </span>
          <span className="tabular-nums text-[color:var(--color-label-tertiary)]">
            {ccToUsd(price)}
          </span>
        </div>
      </div>
    </button>
  );
}
