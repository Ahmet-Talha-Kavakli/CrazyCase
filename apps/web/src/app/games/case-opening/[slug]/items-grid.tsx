'use client';

import { useMemo } from 'react';
import { formatUsd } from '@/lib/format';
import type { SkinRarity } from '@/lib/case-opening';
import { RARITY_COLOR, RARITY_GLOW_RGB, RARITY_TIER } from '../rarity';

interface ItemDTO {
  skinId: string;
  probability: number;
  skin: {
    id: string;
    name: string;
    weapon: string | null;
    rarity: SkinRarity;
    priceCC: string;
    imageUrl: string | null;
  };
}

interface Props {
  items: ItemDTO[];
}

/**
 * Dense items grid. Items are sorted by rarity (descending) then by price,
 * laid out in a single wide grid (sector standard — Hellcase/CSGORoll/Skinclub).
 * Rarity is conveyed via the top stripe + background glow only.
 */
export function ItemsGrid({ items }: Props) {
  const sorted = useMemo(() => {
    return [...items].sort((a, b) => {
      const ta = RARITY_TIER[a.skin.rarity];
      const tb = RARITY_TIER[b.skin.rarity];
      if (ta !== tb) return tb - ta;
      return BigInt(b.skin.priceCC) > BigInt(a.skin.priceCC) ? 1 : -1;
    });
  }, [items]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <h2
          className="uppercase leading-none"
          style={{
            color: 'var(--color-label-primary)',
            fontFamily: 'var(--font-display), sans-serif',
            fontWeight: 700,
            fontSize: 22,
            letterSpacing: '0.04em',
          }}
        >
          Bu Kasanın İçinde
        </h2>
        <span
          className="text-[11px] font-semibold tabular-nums"
          style={{ color: 'var(--color-label-tertiary)' }}
        >
          {items.length} skin
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7">
        {sorted.map((it) => (
          <ItemCard key={it.skinId} item={it} />
        ))}
      </div>
    </div>
  );
}

function ItemCard({ item }: { item: ItemDTO }) {
  const color = RARITY_COLOR[item.skin.rarity];
  const rgb = RARITY_GLOW_RGB[item.skin.rarity];
  const price = BigInt(item.skin.priceCC);
  const pct = item.probability * 100;
  const pctText = pct < 0.5 ? pct.toFixed(3) : pct < 10 ? pct.toFixed(2) : pct.toFixed(1);

  return (
    <div
      className="relative flex flex-col overflow-hidden rounded-[10px] border transition-transform hover:-translate-y-0.5"
      style={{
        background: 'var(--color-surface-primary)',
        borderColor: 'var(--color-border-default)',
      }}
    >
      <div
        className="h-[3px] w-full"
        style={{ background: color }}
        aria-hidden
      />
      <div
        className="grid h-[88px] place-items-center"
        style={{
          background: `radial-gradient(ellipse at center top, rgba(${rgb}, 0.22), transparent 70%)`,
        }}
      >
        {item.skin.imageUrl !== null ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.skin.imageUrl}
            alt=""
            className="max-h-[78px] max-w-[88%] object-contain"
            loading="lazy"
          />
        ) : null}
      </div>

      <div className="flex min-h-[56px] flex-col gap-0.5 px-2.5 pb-2 pt-1.5">
        <div
          className="truncate text-[11px] font-bold leading-tight"
          style={{ color: 'var(--color-label-primary)' }}
        >
          {item.skin.weapon ?? ''}
        </div>
        <div
          className="truncate text-[10px] leading-tight"
          style={{ color: 'var(--color-label-secondary)' }}
        >
          {(item.skin.name.replace(item.skin.weapon ?? '', '').replace(/^\s*\|\s*/, '')) || '—'}
        </div>
        <div className="mt-1 flex items-baseline justify-between gap-1">
          <span
            className="text-[12px] font-extrabold tabular-nums"
            style={{ color }}
          >
            {formatUsd(price)}
          </span>
          <span
            className="text-[9px] font-semibold tabular-nums"
            style={{ color: 'var(--color-label-tertiary)' }}
          >
            {pctText}%
          </span>
        </div>
      </div>
    </div>
  );
}
