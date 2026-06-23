'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  Flame, Package, Search, Sparkles, TrendingUp, Tag, Filter, X,
} from 'lucide-react';
import type { RecentDropTickerItem, SkinRarity } from '@/lib/case-opening';
import { formatUsd } from '@/lib/format';
import { CaseArt } from '../case-art';
import { RARITY_GLOW_RGB, RARITY_ORDER } from '../rarity';
import {
  FloatingParticles, PulseRing, RevealStagger, Shimmer, Tilt,
} from '@/components/fx';
import { CaseCard, type LobbyCase } from './case-card';
import { LiveTicker } from './live-ticker';

interface Props {
  cases: LobbyCase[];
  initialRecentDrops: RecentDropTickerItem[];
}

type SortKey = 'popular' | 'price_asc' | 'price_desc' | 'newest';
type CategoryFilter = 'all' | 'starter' | 'budget' | 'popular' | 'premium' | 'themed' | 'knife' | 'gloves';
type StatusPill = 'all' | 'hot' | 'new' | 'sale';

const CATEGORY_LABELS: Record<CategoryFilter, string> = {
  all: 'Tümü',
  starter: 'Başlangıç',
  budget: 'Ucuz',
  popular: 'Popüler',
  premium: 'Premium',
  themed: 'Renkli',
  knife: 'Bıçak',
  gloves: 'Eldiven',
};

const SORT_LABELS: Record<SortKey, string> = {
  popular: 'Popüler',
  price_asc: 'Fiyat ↑',
  price_desc: 'Fiyat ↓',
  newest: 'Yeni',
};

const STATUS_LABELS: Record<StatusPill, { label: string; tint: string; icon: typeof Flame }> = {
  all:  { label: 'Hepsi',    tint: '#7e8593',  icon: Sparkles },
  hot:  { label: 'Sıcak',   tint: '#f97316',  icon: Flame },
  new:  { label: 'Yeni',    tint: '#22c55e',  icon: Sparkles },
  sale: { label: 'İndirim', tint: '#ef4444',  icon: Tag },
};

export function CaseOpeningLobby({ cases, initialRecentDrops }: Props) {
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [sort, setSort] = useState<SortKey>('popular');
  const [status, setStatus] = useState<StatusPill>('all');
  const [query, setQuery] = useState('');
  const [priceRange, setPriceRange] = useState<[number, number]>([0, 100_000_000]); // cents

  // Derive once: hottest case (#1 by openCount), highest priced (for hero), featured deck.
  const sortedByOpen = useMemo(
    () => [...cases].sort((a, b) => Number(BigInt(b.openCount) - BigInt(a.openCount))),
    [cases],
  );
  const hottestId = sortedByOpen[0]?.id;

  // Hero deck: prefer isFeatured + price desc, fallback to top-priced overall.
  const heroDeck = useMemo(() => {
    const featured = cases.filter((c) => c.isFeatured);
    if (featured.length >= 2) {
      return featured
        .sort((a, b) => Number(BigInt(b.priceCC) - BigInt(a.priceCC)))
        .slice(0, 2);
    }
    return [...cases]
      .sort((a, b) => Number(BigInt(b.priceCC) - BigInt(a.priceCC)))
      .slice(0, 2);
  }, [cases]);

  // Bounds for price slider.
  const priceBounds = useMemo(() => {
    let max = 0;
    for (const c of cases) {
      const v = Number(BigInt(c.priceCC));
      if (v > max) max = v;
    }
    return [0, Math.max(max, 1)] as const;
  }, [cases]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = cases.filter((c) => {
      if (category !== 'all' && c.category !== category) return false;
      if (q !== '' && !c.name.toLowerCase().includes(q)) return false;
      const price = Number(BigInt(c.priceCC));
      if (price < priceRange[0] || price > priceRange[1]) return false;
      if (status === 'hot' && c.id !== hottestId) return false;
      if (status === 'sale' && !c.isOnSale) return false;
      if (status === 'new') {
        // 'new' = no proper backend flag yet → fall back to lowest open_count tier.
        if (BigInt(c.openCount) > 100n) return false;
      }
      return true;
    });
    switch (sort) {
      case 'popular':    list = [...list].sort((a, b) => Number(BigInt(b.openCount) - BigInt(a.openCount))); break;
      case 'price_asc':  list = [...list].sort((a, b) => Number(BigInt(a.priceCC) - BigInt(b.priceCC))); break;
      case 'price_desc': list = [...list].sort((a, b) => Number(BigInt(b.priceCC) - BigInt(a.priceCC))); break;
      case 'newest':     list = [...list].reverse(); break;
    }
    return list;
  }, [cases, category, sort, status, query, priceRange, hottestId]);

  const activeFiltersCount =
    (category !== 'all' ? 1 : 0) +
    (status !== 'all' ? 1 : 0) +
    (query !== '' ? 1 : 0) +
    (priceRange[1] < priceBounds[1] || priceRange[0] > 0 ? 1 : 0);

  const clearFilters = () => {
    setCategory('all');
    setStatus('all');
    setQuery('');
    setPriceRange([0, priceBounds[1]]);
  };

  return (
    <div className="relative mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-8 pb-20 sm:px-6">
      {/* ─────── Hero — two featured cases side-by-side ─────── */}
      <RevealStagger stagger={120}>
        <HeroDuo cases={heroDeck} />
      </RevealStagger>

      {/* ─────── Live ticker — recent drops marquee ─────── */}
      <LiveTicker initialDrops={initialRecentDrops} />

      {/* ─────── Filter bar ─────── */}
      <section
        className="sticky top-3 z-20 rounded-[16px] border p-3 backdrop-blur-xl"
        style={{
          background: 'color-mix(in srgb, var(--color-surface-primary) 86%, transparent)',
          borderColor: 'var(--color-border-default)',
          boxShadow: '0 8px 24px rgba(0,0,0,0.30)',
        }}
      >
        <div className="flex flex-wrap items-center gap-3">
          {/* Search */}
          <div className="relative min-w-[200px] flex-1 sm:max-w-[280px]">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--color-label-tertiary)' }}
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Kasa ara…"
              className="h-10 w-full rounded-[10px] border pl-9 pr-3 text-[13px] outline-none focus:!border-[color:var(--color-accent)]"
              style={{
                background: 'var(--color-surface-tertiary)',
                borderColor: 'var(--color-border-default)',
                color: 'var(--color-label-primary)',
              }}
            />
          </div>

          {/* Status pills */}
          <div className="flex items-center gap-1.5">
            {(Object.keys(STATUS_LABELS) as StatusPill[]).map((s) => {
              const opt = STATUS_LABELS[s];
              const active = s === status;
              const Icon = opt.icon;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatus(s)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border px-3 text-[11px] font-bold uppercase tracking-[0.08em] transition-colors"
                  style={{
                    background: active ? `color-mix(in srgb, ${opt.tint} 16%, transparent)` : 'var(--color-surface-tertiary)',
                    borderColor: active ? opt.tint : 'var(--color-border-default)',
                    color: active ? opt.tint : 'var(--color-label-secondary)',
                  }}
                >
                  <Icon size={12} />
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Sort */}
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="h-10 rounded-[10px] border px-3 text-[12px] font-bold outline-none focus:!border-[color:var(--color-accent)]"
            style={{
              background: 'var(--color-surface-tertiary)',
              borderColor: 'var(--color-border-default)',
              color: 'var(--color-label-primary)',
            }}
          >
            {(Object.keys(SORT_LABELS) as SortKey[]).map((s) => (
              <option key={s} value={s}>{SORT_LABELS[s]}</option>
            ))}
          </select>

          <div className="flex-1" />

          {/* Reset */}
          {activeFiltersCount > 0 && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] px-3 text-[12px] font-semibold transition-colors hover:bg-[color:var(--color-surface-tertiary)]"
              style={{ color: 'var(--color-label-secondary)' }}
            >
              <X size={12} /> Filtreyi temizle · {activeFiltersCount}
            </button>
          )}
        </div>

        {/* Category chip row */}
        <div className="mt-3 flex flex-wrap gap-1.5 border-t pt-3"
          style={{ borderColor: 'var(--color-border-default)' }}>
          {(Object.keys(CATEGORY_LABELS) as CategoryFilter[]).map((c) => {
            const active = c === category;
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                className="inline-flex h-7 items-center rounded-full border px-3 text-[11px] font-bold uppercase tracking-[0.06em] transition-colors"
                style={{
                  background: active ? 'var(--color-accent)' : 'transparent',
                  borderColor: active ? 'var(--color-accent)' : 'var(--color-border-default)',
                  color: active ? 'var(--color-label-inverted)' : 'var(--color-label-secondary)',
                }}
              >
                {CATEGORY_LABELS[c]}
              </button>
            );
          })}
        </div>
      </section>

      {/* ─────── Grid ─────── */}
      {filtered.length === 0 ? (
        <EmptyState onClear={clearFilters} />
      ) : (
        <RevealStagger stagger={50}>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
            {filtered.map((c) => (
              <Tilt key={c.id} max={7} scale={1.03} glare>
                <CaseCard
                  cf={c}
                  isHot={c.id === hottestId && BigInt(c.openCount) > 50n && status !== 'hot'}
                  isNew={false}
                />
              </Tilt>
            ))}
          </div>
        </RevealStagger>
      )}
    </div>
  );
}

/* ─────────── Hero duo — two featured cases ─────────── */

function HeroDuo({ cases }: { cases: LobbyCase[] }) {
  if (cases.length === 0) return null;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {cases.map((cf, i) => (
        <HeroCase key={cf.id} cf={cf} accent={i === 0} />
      ))}
    </div>
  );
}

function HeroCase({ cf, accent }: { cf: LobbyCase; accent: boolean }) {
  // Pick dominant rarity for the glow theme.
  let topRarity: SkinRarity = 'milspec';
  for (const r of [...RARITY_ORDER].reverse()) {
    if ((cf.rarityDistribution[r] ?? 0) > 0) { topRarity = r; break; }
  }
  const rgb = RARITY_GLOW_RGB[topRarity];

  const topItem = cf.topItems[0] ?? null;

  return (
    <Link
      href={`/games/case-opening/${cf.slug}`}
      className="group relative flex h-[260px] items-center overflow-hidden rounded-[20px] border transition-transform hover:-translate-y-1"
      style={{
        background:
          `linear-gradient(135deg, color-mix(in srgb, rgba(${rgb}, 1) 16%, var(--color-surface-primary)) 0%, var(--color-surface-primary) 60%)`,
        borderColor: `rgba(${rgb}, 0.35)`,
        boxShadow: `0 16px 40px rgba(${rgb}, 0.18)`,
      }}
    >
      {/* Particles + glow */}
      <FloatingParticles count={14} color={`rgba(${rgb},0.40)`} size={2.5} />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(ellipse 60% 70% at 25% 50%, rgba(${rgb},0.30) 0%, transparent 65%)`,
        }}
        aria-hidden
      />

      <div className="relative z-[1] grid w-full grid-cols-[1.1fr_1fr] items-center gap-4 px-6 sm:px-8">
        {/* Left — copy */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            {accent ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.10em]"
                style={{ borderColor: 'var(--color-accent)', color: 'var(--color-accent)', background: 'color-mix(in srgb, var(--color-accent) 12%, transparent)' }}>
                <Sparkles size={10} />
                Öne çıkan
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.10em]"
                style={{ borderColor: `rgba(${rgb},0.50)`, color: `rgb(${rgb})`, background: `rgba(${rgb},0.10)` }}>
                <TrendingUp size={10} />
                Premium
              </span>
            )}
            {cf.isOnSale && (
              <span className="inline-flex items-center gap-1 rounded-[6px] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.10em] text-white shadow-lg"
                style={{ background: 'linear-gradient(135deg, #ef4444, #dc2626)' }}>
                <Tag size={10} /> İndirim
              </span>
            )}
          </div>
          <h3 className="text-[38px] uppercase leading-[1.0]"
            style={{
              color: 'var(--color-label-primary)',
              fontFamily: 'var(--font-display), sans-serif',
              fontWeight: 700,
              letterSpacing: '0.01em',
            }}>
            {cf.name}
          </h3>
          {topItem !== null && (
            <p className="text-[12px]"
              style={{ color: 'var(--color-label-tertiary)' }}>
              En değerli drop:
              <span className="ml-1 font-bold" style={{ color: `rgb(${rgb})` }}>
                {topItem.name}
              </span>
            </p>
          )}
          <div className="mt-1">
            <Shimmer color="rgba(255,255,255,0.10)" duration={2800}>
              <span className="inline-flex h-11 items-center rounded-[12px] px-5 text-[16px] font-extrabold tabular-nums text-white shadow-[0_6px_18px_rgba(22,163,74,0.35)] transition-transform group-hover:scale-105"
                style={{ background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)' }}>
                {formatUsd(BigInt(cf.priceCC))}
              </span>
            </Shimmer>
          </div>
        </div>

        {/* Right — case art */}
        <div className="relative flex h-full items-center justify-center">
          <CaseArt
            imageUrl={cf.imageUrl}
            name={cf.name}
            colorTheme={cf.colorTheme}
            overlayImageUrl={topItem?.imageUrl ?? null}
            overlayName={topItem?.name ?? null}
            topRgb={rgb}
            overlayMaxHeight={130}
            overlayMaxWidthPct={62}
          />
        </div>
      </div>

      {/* Hover ring */}
      <span
        className="pointer-events-none absolute inset-0 rounded-[20px] opacity-0 transition-opacity group-hover:opacity-100"
        style={{ boxShadow: `0 20px 50px rgba(${rgb},0.45), 0 0 0 1.5px rgba(${rgb},0.65)` }}
        aria-hidden
      />
    </Link>
  );
}

/* ─────────── Empty state ─────────── */

function EmptyState({ onClear }: { onClear: () => void }) {
  return (
    <div
      className="relative overflow-hidden rounded-[14px] border-[1.5px] border-dashed p-12 text-center"
      style={{ borderColor: 'var(--color-border-default)' }}
    >
      <FloatingParticles count={10} size={2} />
      <div className="relative">
        <Package size={32} className="mx-auto mb-3" style={{ color: 'var(--color-label-tertiary)' }} />
        <div className="text-[15px] font-bold" style={{ color: 'var(--color-label-primary)' }}>
          Filtreyle eşleşen kasa yok
        </div>
        <div className="mt-1 text-[12px]" style={{ color: 'var(--color-label-tertiary)' }}>
          Farklı kategori, fiyat aralığı veya arama dene.
        </div>
        <button
          type="button"
          onClick={onClear}
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-[10px] border px-4 text-[12px] font-bold transition-colors hover:bg-[color:var(--color-surface-tertiary)]"
          style={{
            borderColor: 'var(--color-border-default)',
            color: 'var(--color-label-secondary)',
          }}
        >
          <Filter size={12} /> Filtreyi temizle
        </button>
      </div>
    </div>
  );
}
