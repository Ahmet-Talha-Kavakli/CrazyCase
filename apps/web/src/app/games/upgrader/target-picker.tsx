'use client';

import { useMemo, useState } from 'react';
import { Search, Target as TargetIcon, Check, AlertTriangle } from 'lucide-react';
import { cn } from '@crazycase/ui/lib/cn';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
import { SkinThumbnail } from '@/components/skin/skin-thumbnail';
import { RarityBadge } from '@/components/skin/rarity-badge';
import { formatCC, rarityColor } from '@/lib/format';
import { UPGRADER_HOUSE_EDGE, UPGRADER_MAX_PROBABILITY } from '@crazycase/game-upgrader';
import type { SerialisedSkin } from './upgrader-room';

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

type SortKey = 'price-asc' | 'price-desc' | 'prob-desc';

interface Props {
  catalogue: SerialisedSkin[];
  sourcePriceCC: bigint | null;
  selectedSkinId: string | null;
  onSelect: (skinId: string | null) => void;
  disabled?: boolean;
}

/**
 * Pure probability fn — same math as upgrader-session.ts. Inlined for the
 * preview UI so we don't depend on the engine package in the client bundle.
 */
function probabilityForUpgrade(sourceCC: bigint, targetCC: bigint): number {
  if (sourceCC <= 0n || targetCC <= 0n) return 0;
  if (targetCC <= sourceCC) return 0;
  const fair = Number(sourceCC) / Number(targetCC);
  return Math.min(fair * UPGRADER_HOUSE_EDGE, UPGRADER_MAX_PROBABILITY);
}

export function TargetPicker({
  catalogue,
  sourcePriceCC,
  selectedSkinId,
  onSelect,
  disabled = false,
}: Props) {
  const [query, setQuery] = useState('');
  const [rarity, setRarity] = useState<RarityFilter>('all');
  const [sort, setSort] = useState<SortKey>('price-asc');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalogue
      .filter((s) =>
        sourcePriceCC === null ? true : BigInt(s.priceCC) > sourcePriceCC,
      )
      .filter((s) => (rarity === 'all' ? true : s.rarity === rarity))
      .filter((s) =>
        q === ''
          ? true
          : s.name.toLowerCase().includes(q) || s.weapon.toLowerCase().includes(q),
      )
      .sort((a, b) => {
        const pa = BigInt(a.priceCC);
        const pb = BigInt(b.priceCC);
        if (sort === 'price-asc') return pa < pb ? -1 : pa > pb ? 1 : 0;
        if (sort === 'price-desc') return pa > pb ? -1 : pa < pb ? 1 : 0;
        // prob-desc → highest probability first (= cheapest target relative to source)
        return pa < pb ? -1 : pa > pb ? 1 : 0;
      });
  }, [catalogue, sourcePriceCC, rarity, query, sort]);

  return (
    <Card variant="glass" padding="md" radius="xl" className="flex h-full flex-col">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <Heading level="headline" as="h2">
            Hedef
          </Heading>
          <Text variant="footnote" className="mt-0.5">
            Daha pahalı bir skin seç
          </Text>
        </div>
        <Badge size="xs" tone="neutral">
          {filtered.length}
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

      <div className="mb-2 flex flex-wrap gap-1">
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

      <div className="mb-3 flex items-center gap-1 text-[10px]">
        <span className="text-[color:var(--color-label-tertiary)]">Sırala:</span>
        {(
          [
            ['price-asc', '₵ ↑'],
            ['price-desc', '₵ ↓'],
            ['prob-desc', 'Şans ↓'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSort(k)}
            disabled={disabled}
            className={cn(
              'rounded-[--radius-sm] px-2 py-0.5 font-semibold transition',
              sort === k
                ? 'bg-[color:var(--color-surface-secondary)] text-[color:var(--color-label-primary)]'
                : 'text-[color:var(--color-label-tertiary)] hover:text-[color:var(--color-label-secondary)]',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {sourcePriceCC === null && (
        <div className="mb-2 flex items-start gap-2 rounded-[--radius-sm] border border-[color:var(--color-system-yellow)]/40 bg-[color:var(--color-system-yellow)]/10 px-2.5 py-1.5 text-[11px] text-[color:var(--color-system-yellow)]">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
          Önce envanterden bir skin seç — hedef listesi senin skinine göre filtrelenir.
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto pr-1" style={{ maxHeight: '420px' }}>
        {filtered.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center gap-2 rounded-[--radius-md] border border-dashed border-[color:var(--color-separator)] text-center">
            <TargetIcon
              className="h-6 w-6 text-[color:var(--color-label-tertiary)]"
              aria-hidden
            />
            <Text variant="footnote">
              {sourcePriceCC === null
                ? 'Kaynak skin seç'
                : 'Bu fiyat üzeri hedef bulunamadı'}
            </Text>
          </div>
        ) : (
          <ul className="grid grid-cols-2 gap-2">
            {filtered.map((skin) => {
              const selected = selectedSkinId === skin.id;
              const color = rarityColor(skin.rarity);
              const targetCC = BigInt(skin.priceCC);
              const prob =
                sourcePriceCC !== null
                  ? probabilityForUpgrade(sourcePriceCC, targetCC)
                  : 0;
              const mult =
                sourcePriceCC !== null && sourcePriceCC > 0n
                  ? Number(targetCC) / Number(sourcePriceCC)
                  : 0;
              return (
                <li key={skin.id}>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onSelect(selected ? null : skin.id)}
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
                    <SkinThumbnail skin={skin} size="xs" />
                    <div className="mt-1.5">
                      <RarityBadge rarity={skin.rarity} size="xs" />
                      <div className="mt-0.5 truncate text-[11px] font-medium text-[color:var(--color-label-primary)]">
                        {skin.name}
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between gap-1">
                        <span className="text-[12px] font-semibold tabular-nums text-[color:var(--color-label-primary)]">
                          {formatCC(targetCC)}
                        </span>
                        <span className="text-[9px] text-[color:var(--color-label-tertiary)]">
                          CC
                        </span>
                      </div>
                      {sourcePriceCC !== null && (
                        <div className="mt-0.5 flex items-center justify-between text-[10px] tabular-nums">
                          <span className="text-[color:var(--color-system-green)]">
                            {(prob * 100).toFixed(1)}%
                          </span>
                          <span className="text-[color:var(--color-label-tertiary)]">
                            {mult.toFixed(2)}×
                          </span>
                        </div>
                      )}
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
