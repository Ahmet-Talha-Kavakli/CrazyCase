'use client';

import { useMemo, useState } from 'react';
import { Search, Inbox, Check } from 'lucide-react';
import { cn } from '@crazycase/ui/lib/cn';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
import { SkinThumbnail } from '@/components/skin/skin-thumbnail';
import { RarityBadge } from '@/components/skin/rarity-badge';
import { formatCC, rarityColor } from '@/lib/format';
import type { InventoryItem } from '@/lib/store';

const RARITIES = [
  'all',
  'consumer',
  'industrial',
  'milspec',
  'restricted',
  'classified',
  'covert',
  'contraband',
] as const;
type RarityFilter = (typeof RARITIES)[number];

interface Props {
  inventory: InventoryItem[];
  selectedInstanceId: string | null;
  onSelect: (instanceId: string | null) => void;
  /** Disabled while a round is animating — selection should not change mid-spin. */
  disabled?: boolean;
}

export function SourcePicker({
  inventory,
  selectedInstanceId,
  onSelect,
  disabled = false,
}: Props) {
  const [query, setQuery] = useState('');
  const [rarity, setRarity] = useState<RarityFilter>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inventory
      .filter((i) => (rarity === 'all' ? true : i.skin.rarity === rarity))
      .filter((i) =>
        q === ''
          ? true
          : i.skin.name.toLowerCase().includes(q) ||
            i.skin.weapon.toLowerCase().includes(q),
      )
      .sort((a, b) => {
        const pa = a.skin.priceCC;
        const pb = b.skin.priceCC;
        if (pa === pb) return 0;
        return pa > pb ? -1 : 1;
      });
  }, [inventory, query, rarity]);

  return (
    <Card variant="glass" padding="md" radius="xl" className="flex h-full flex-col">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <Heading level="headline" as="h2">
            Envanter
          </Heading>
          <Text variant="footnote" className="mt-0.5">
            Yükseltmek istediğin skini seç
          </Text>
        </div>
        <Badge size="xs" tone="neutral">
          {inventory.length}
        </Badge>
      </div>

      <div className="mb-2 flex items-center gap-2 rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] px-2.5 py-1.5">
        <Search className="h-3.5 w-3.5 text-[color:var(--color-label-tertiary)]" aria-hidden />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ara…"
          className="w-full bg-transparent text-[13px] outline-none placeholder:text-[color:var(--color-label-tertiary)]"
          disabled={disabled}
        />
      </div>

      <div className="mb-3 flex flex-wrap gap-1">
        {RARITIES.map((r) => (
          <button
            key={r}
            type="button"
            disabled={disabled}
            onClick={() => setRarity(r)}
            className={cn(
              'rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider transition',
              rarity === r
                ? 'bg-[color:var(--color-accent)] text-white'
                : 'bg-[color:var(--color-surface-tertiary)] text-[color:var(--color-label-secondary)] hover:bg-[color:var(--color-surface-secondary)]',
              disabled && 'opacity-40',
            )}
          >
            {r === 'all' ? 'Hepsi' : r}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pr-1" style={{ maxHeight: '420px' }}>
        {filtered.length === 0 ? (
          <EmptyState hasInventory={inventory.length > 0} />
        ) : (
          <ul className="grid grid-cols-2 gap-2">
            {filtered.map((item) => {
              const selected = selectedInstanceId === item.instanceId;
              const color = rarityColor(item.skin.rarity);
              return (
                <li key={item.instanceId}>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onSelect(selected ? null : item.instanceId)}
                    className={cn(
                      'group relative w-full overflow-hidden rounded-[--radius-md] border bg-[color:var(--color-surface-tertiary)] p-2 text-left transition',
                      selected
                        ? 'border-[color:var(--color-accent)] shadow-[0_0_0_2px_var(--color-accent)]'
                        : 'border-[color:var(--color-separator)] hover:border-[color:var(--color-label-tertiary)]',
                      disabled && 'cursor-not-allowed opacity-50',
                    )}
                    style={{
                      backgroundImage: selected
                        ? `linear-gradient(180deg, ${color}22, transparent 70%)`
                        : undefined,
                    }}
                  >
                    {selected && (
                      <span
                        className="absolute right-1.5 top-1.5 z-10 inline-flex h-5 w-5 items-center justify-center rounded-full"
                        style={{ backgroundColor: 'var(--color-accent)' }}
                      >
                        <Check className="h-3 w-3 text-white" aria-hidden />
                      </span>
                    )}
                    <SkinThumbnail skin={item.skin} size="xs" />
                    <div className="mt-1.5">
                      <RarityBadge rarity={item.skin.rarity} size="xs" />
                      <div className="mt-0.5 truncate text-[11px] font-medium text-[color:var(--color-label-primary)]">
                        {item.skin.name}
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between gap-2">
                        <span className="text-[12px] font-semibold tabular-nums text-[color:var(--color-label-primary)]">
                          {formatCC(item.skin.priceCC)}
                        </span>
                        <span className="text-[9px] text-[color:var(--color-label-tertiary)]">
                          CC
                        </span>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}

function EmptyState({ hasInventory }: { hasInventory: boolean }) {
  return (
    <div className="flex h-40 flex-col items-center justify-center gap-2 rounded-[--radius-md] border border-dashed border-[color:var(--color-separator)] text-center">
      <Inbox className="h-6 w-6 text-[color:var(--color-label-tertiary)]" aria-hidden />
      <Text variant="footnote">
        {hasInventory ? 'Filtreyle eşleşen skin yok' : 'Envanterin boş — önce bir kasa aç'}
      </Text>
    </div>
  );
}
