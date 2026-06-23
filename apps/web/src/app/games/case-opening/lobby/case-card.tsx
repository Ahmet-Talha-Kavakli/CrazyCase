'use client';

import Link from 'next/link';
import { formatUsd } from '@/lib/format';
import type { SkinRarity } from '@/lib/case-opening';
import { RARITY_COLOR, RARITY_GLOW_RGB, RARITY_ORDER } from '../rarity';
import { CaseArt } from '../case-art';

export interface LobbyCase {
  id: string;
  slug: string;
  name: string;
  category: string;
  priceCC: string;
  imageUrl: string;
  isFeatured: boolean;
  isOnSale: boolean;
  colorTheme: string | null;
  displayOriginalPriceCC: string | null;
  openCount: string;
  rarityDistribution: Record<SkinRarity, number>;
  topItems: Array<{
    skinId: string;
    name: string;
    rarity: SkinRarity;
    imageUrl: string | null;
    priceCC: string;
  }>;
}

interface Props {
  cf: LobbyCase;
  /** When true, render a HOT chip (rendered for highest open_count item in current view). */
  isHot?: boolean;
  /** When true, render a NEW chip (case added recently). */
  isNew?: boolean;
}

export function CaseCard({ cf, isHot = false, isNew = false }: Props) {
  // Determine the dominant (highest) rarity in the case for the ambient glow.
  let topRarity: SkinRarity = 'milspec';
  for (const r of [...RARITY_ORDER].reverse()) {
    if ((cf.rarityDistribution[r] ?? 0) > 0) { topRarity = r; break; }
  }
  const topRgb = RARITY_GLOW_RGB[topRarity];
  const topColor = RARITY_COLOR[topRarity];
  const priceCC = BigInt(cf.priceCC);
  const originalCC =
    cf.isOnSale && cf.displayOriginalPriceCC !== null
      ? BigInt(cf.displayOriginalPriceCC)
      : null;

  // Hellcase-style layered composition: empty case base + skin floating on top.
  // CaseArt component handles the layering; we pass the top item as overlay.
  const overlaySkin: LobbyCase['topItems'][number] | null =
    cf.colorTheme !== null && cf.topItems.length > 0 ? cf.topItems[0] ?? null : null;

  return (
    <Link
      href={`/games/case-opening/${cf.slug}`}
      className="group relative flex flex-col overflow-hidden rounded-[18px] border transition-all hover:-translate-y-1.5"
      style={{
        background: 'linear-gradient(180deg, rgba(20,25,35,0.04) 0%, var(--color-surface-primary) 100%)',
        borderColor: 'var(--color-border-default)',
        boxShadow: cf.isFeatured
          ? `0 8px 24px rgba(${topRgb}, 0.18)`
          : '0 2px 8px rgba(20,25,35,0.06)',
      }}
    >
      {/* Big ambient glow behind the art — Hellcase-style aura */}
      <div
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background: `radial-gradient(ellipse 80% 65% at 50% 35%, rgba(${topRgb}, 0.28) 0%, transparent 70%)`,
        }}
        aria-hidden
      />

      {/* Top chips */}
      <div className="absolute left-3 top-3 z-10 flex gap-1.5">
        {isHot && (
          <span
            className="flex items-center gap-1 rounded-[6px] px-2 py-0.5 text-[9px] font-bold uppercase tabular-nums"
            style={{
              background: 'linear-gradient(135deg, #ef4444, #f97316)',
              color: '#fff',
              letterSpacing: '0.10em',
              boxShadow: '0 2px 6px rgba(239,68,68,0.40)',
            }}
          >
            <FlameIcon /> HOT
          </span>
        )}
        {isNew && (
          <span
            className="rounded-[6px] px-2 py-0.5 text-[9px] font-bold uppercase"
            style={{
              background: 'var(--color-accent)',
              color: 'var(--color-label-inverted)',
              letterSpacing: '0.10em',
            }}
          >
            NEW
          </span>
        )}
      </div>

      {/* SALE chip — top-right, dramatic */}
      {cf.isOnSale && (
        <div className="absolute right-3 top-3 z-10">
          <span
            className="rounded-[6px] px-2.5 py-1 text-[10px] font-extrabold uppercase"
            style={{
              background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
              color: '#fff',
              letterSpacing: '0.12em',
              boxShadow: '0 4px 12px rgba(239,68,68,0.50)',
            }}
          >
            SALE
          </span>
        </div>
      )}

      {/* Case art stage — Hellcase-style layered composition (see CaseArt). */}
      <div className="relative z-1 flex h-[260px] items-center justify-center">
        <CaseArt
          imageUrl={cf.imageUrl}
          name={cf.name}
          colorTheme={cf.colorTheme}
          overlayImageUrl={overlaySkin?.imageUrl ?? null}
          overlayName={overlaySkin?.name ?? null}
          topRgb={topRgb}
          overlayMaxHeight={140}
          overlayMaxWidthPct={60}
        />
      </div>

      {/* Body */}
      <div className="relative z-[1] flex flex-col items-center gap-2.5 px-4 pb-4 pt-1">
        <h3
          className="truncate text-center text-[22px] uppercase leading-none"
          style={{
            color: 'var(--color-label-primary)',
            fontFamily: 'var(--font-display), sans-serif',
            fontWeight: 700,
            letterSpacing: '0.03em',
          }}
        >
          {cf.name}
        </h3>

        <div className="flex items-center justify-center gap-2">
          <span
            className="flex h-11 items-center rounded-[10px] px-5 text-[17px] font-extrabold tabular-nums transition-all group-hover:scale-105"
            style={{
              background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
              color: '#fff',
              boxShadow: '0 4px 14px rgba(22,163,74,0.40), 0 0 0 1px rgba(22,163,74,0.50) inset',
              letterSpacing: '0.02em',
            }}
          >
            {formatUsd(priceCC)}
          </span>
          {originalCC !== null && (
            <span
              className="text-[14px] font-bold tabular-nums line-through"
              style={{ color: '#94a3b8' }}
            >
              {formatUsd(originalCC)}
            </span>
          )}
        </div>
      </div>

      {/* Hover rarity ring */}
      <span
        className="pointer-events-none absolute inset-0 rounded-[18px] opacity-0 transition-opacity group-hover:opacity-100"
        style={{
          boxShadow: `0 14px 36px rgba(${topRgb}, 0.40), 0 0 0 1.5px ${topColor}`,
        }}
        aria-hidden
      />
    </Link>
  );
}

function FlameIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="size-[10px]" aria-hidden>
      <path d="M12 2c1.5 4 5 5 5 9.5 0 3-2.5 5.5-5 5.5s-5-2.5-5-5.5C7 9 9 7 9 5c1 1 2 1.5 3-3z" />
    </svg>
  );
}
