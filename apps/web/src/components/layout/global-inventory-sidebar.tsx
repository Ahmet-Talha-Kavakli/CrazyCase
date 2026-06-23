'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, PackageOpen, Search, ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import { useUser } from '@clerk/nextjs';
import { cn } from '@crazycase/ui/lib/cn';
import { formatUsd } from '@/lib/format';
import { useWallet, type InventoryItem } from '@/lib/store';
import { useGlobalSidebar } from '@/lib/global-sidebar-store';
import { useSelectionContext } from '@/lib/inventory-selection-context';

interface DbInventoryRow {
  id: string;
  skinId: string;
  name: string;
  weapon: string | null;
  rarity: string;
  isStattrak: boolean;
  valueCc: string;
  imageUrl: string | null;
  acquiredAt: string;
}

function mapDbItem(row: DbInventoryRow): InventoryItem {
  return {
    instanceId: row.id,
    acquiredAt: Date.parse(row.acquiredAt) || Date.now(),
    source: 'case-opening',
    skin: {
      id: row.skinId,
      name: row.name.includes('|') ? row.name.split('|').slice(1).join('|').trim() : row.name,
      weapon: row.weapon ?? row.name.split('|')[0]?.trim() ?? 'Item',
      exterior: 'FT' as const,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      rarity: row.rarity as any,
      priceCC: (() => { try { return BigInt(row.valueCc); } catch { return 0n; } })(),
      imageUrl: row.imageUrl ?? '',
      statTrak: row.isStattrak,
    },
  };
}

const SIDEBAR_WIDTH = 300;

type SortKey = 'value_desc' | 'value_asc' | 'newest';
type FilterKey = 'all' | 'rifle' | 'knife' | 'gloves' | 'pistol' | 'smg';

const FILTER_OPTIONS: { value: FilterKey; label: string }[] = [
  { value: 'all', label: 'Tüm silahlar' },
  { value: 'knife', label: 'Bıçaklar' },
  { value: 'rifle', label: 'Tüfekler' },
  { value: 'pistol', label: 'Tabancalar' },
  { value: 'smg', label: 'SMG' },
  { value: 'gloves', label: 'Eldivenler' },
];

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'value_desc', label: 'Değer (yüksek → düşük)' },
  { value: 'value_asc', label: 'Değer (düşük → yüksek)' },
  { value: 'newest', label: 'En yeni önce' },
];

const RARITY_COLOR: Record<string, string> = {
  consumer: 'var(--color-rarity-consumer)',
  industrial: 'var(--color-rarity-industrial)',
  milspec: 'var(--color-rarity-milspec)',
  restricted: 'var(--color-rarity-restricted)',
  classified: 'var(--color-rarity-classified)',
  covert: 'var(--color-rarity-covert)',
  contraband: 'var(--color-rarity-contraband)',
  extraordinary: 'var(--color-rarity-extraordinary)',
};

const RARITY_LABEL: Record<string, string> = {
  consumer: 'Consumer',
  industrial: 'Industrial',
  milspec: 'Mil-Spec',
  restricted: 'Restricted',
  classified: 'Classified',
  covert: 'Covert',
  contraband: 'Contraband',
  extraordinary: 'Extraordinary',
};

const RARITY_HALO_RGB: Record<string, string> = {
  consumer: '107, 115, 115',
  industrial: '75, 105, 255',
  milspec: '75, 105, 255',
  restricted: '136, 71, 255',
  classified: '217, 70, 239',
  covert: '239, 68, 68',
  contraband: '217, 119, 6',
  extraordinary: '180, 83, 9',
};

function matchFilter(weapon: string, f: FilterKey): boolean {
  if (f === 'all') return true;
  const w = weapon.toLowerCase();
  if (f === 'rifle') return /ak-47|m4|aug|sg|famas|galil|krieg/i.test(w);
  if (f === 'knife') return /knife|karambit|bayonet|daggers|★/i.test(w);
  if (f === 'gloves') return /glove|wraps/i.test(w);
  if (f === 'pistol') return /glock|usp|p250|deagle|five|tec|cz|p2000|r8|dual/i.test(w);
  if (f === 'smg') return /mp7|mp9|mp5|p90|bizon|mac|ump/i.test(w);
  return true;
}

export function GlobalInventorySidebar() {
  const { isSignedIn } = useUser();
  const inventory = useWallet((s) => s.inventory);
  const setInventory = useWallet((s) => s.setInventory);
  const isOpen = useGlobalSidebar((s) => s.isOpen);
  const toggle = useGlobalSidebar((s) => s.toggle);
  const selection = useSelectionContext();

  const [mounted, setMounted] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [sort, setSort] = useState<SortKey>('value_desc');

  useEffect(() => setMounted(true), []);

  // When signed in, DB is the source of truth for inventory. Pull on mount + poll.
  useEffect(() => {
    if (!isSignedIn) return;
    let cancelled = false;
    const fetcher = async () => {
      try {
        const res = await fetch('/api/inventory?status=available&limit=500', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { items?: DbInventoryRow[] };
        if (cancelled || !Array.isArray(data.items)) return;
        setInventory(data.items.map(mapDbItem));
      } catch { /* transient */ }
    };
    void fetcher();
    const id = setInterval(fetcher, 8000);
    // Also expose a manual refresh hook via custom event for case-detail to trigger.
    const onRefresh = () => void fetcher();
    window.addEventListener('cc-inventory-refresh', onRefresh);
    return () => { cancelled = true; clearInterval(id); window.removeEventListener('cc-inventory-refresh', onRefresh); };
  }, [isSignedIn, setInventory]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let items = inventory.filter((it) => {
      if (!matchFilter(it.skin.weapon, filter)) return false;
      if (q !== '' && !`${it.skin.weapon} ${it.skin.name}`.toLowerCase().includes(q)) return false;
      return true;
    });
    items = [...items];
    if (sort === 'value_desc') items.sort((a, b) => (b.skin.priceCC > a.skin.priceCC ? 1 : -1));
    else if (sort === 'value_asc') items.sort((a, b) => (a.skin.priceCC > b.skin.priceCC ? 1 : -1));
    else items.sort((a, b) => b.acquiredAt - a.acquiredAt);
    return items;
  }, [inventory, query, filter, sort]);

  const selectedSet = useMemo(
    () => new Set(selection?.selectedIds ?? []),
    [selection?.selectedIds],
  );

  const inventoryCount = mounted ? inventory.length : 0;

  return (
    <div
      className="sticky top-[64px] z-10 flex h-[calc(100vh-64px)] shrink-0 self-start"
      style={{
        width: isOpen ? SIDEBAR_WIDTH : 0,
        transition: 'width 280ms cubic-bezier(0.32, 0.72, 0, 1)',
      }}
    >
      <aside
        className="relative flex h-full flex-col overflow-hidden"
        style={{
          width: SIDEBAR_WIDTH,
          background: 'var(--color-surface-primary)',
          borderRight: '1px solid var(--color-border-default)',
          opacity: isOpen ? 1 : 0,
          pointerEvents: isOpen ? 'auto' : 'none',
          transform: isOpen ? 'translateX(0)' : `translateX(-${SIDEBAR_WIDTH}px)`,
          overscrollBehavior: 'contain',
          transition: 'opacity 220ms ease-out, transform 280ms cubic-bezier(0.32, 0.72, 0, 1)',
        }}
      >
      <div className="flex flex-col gap-3 p-[18px]">
        <div className="flex items-center justify-between">
          <span
            className="text-[10px] font-bold uppercase"
            style={{ letterSpacing: '0.14em', color: 'var(--color-label-secondary)' }}
          >
            Envanter
          </span>
          <span
            className="text-[11px] font-semibold tabular-nums"
            style={{ color: 'var(--color-label-secondary)' }}
          >
            {inventoryCount} skin
          </span>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-[10px] top-1/2 size-[14px] -translate-y-1/2"
            style={{ color: 'var(--color-label-tertiary)' }}
            aria-hidden
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Skin ara…"
            className="h-10 w-full rounded-[10px] border pl-9 pr-3 text-[13px] outline-none focus:!border-[color:var(--color-accent)]"
            style={{
              background: 'var(--color-surface-tertiary)',
              borderColor: 'var(--color-border-subtle)',
              color: 'var(--color-label-primary)',
            }}
          />
        </div>

        <div className="relative">
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as FilterKey)}
            className="h-9 w-full appearance-none rounded-[10px] border pl-3 pr-8 text-[12px] font-medium outline-none focus:!border-[color:var(--color-accent)]"
            style={{
              background: 'var(--color-surface-tertiary)',
              borderColor: 'var(--color-border-subtle)',
              color: 'var(--color-label-primary)',
            }}
          >
            {FILTER_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-[10px] top-1/2 size-[14px] -translate-y-1/2"
            style={{ color: 'var(--color-label-tertiary)' }}
            aria-hidden
          />
        </div>

        <div className="relative">
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="h-9 w-full appearance-none rounded-[10px] border pl-3 pr-8 text-[12px] font-medium outline-none focus:!border-[color:var(--color-accent)]"
            style={{
              background: 'var(--color-surface-tertiary)',
              borderColor: 'var(--color-border-subtle)',
              color: 'var(--color-label-primary)',
            }}
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-[10px] top-1/2 size-[14px] -translate-y-1/2"
            style={{ color: 'var(--color-label-tertiary)' }}
            aria-hidden
          />
        </div>
      </div>

      <div
        className="flex-1 overflow-y-auto px-[18px] pb-4"
        style={{ scrollbarWidth: 'thin', overscrollBehavior: 'contain' }}
      >
        {!mounted ? (
          <SkeletonGrid />
        ) : filtered.length === 0 ? (
          <EmptyState hasAny={inventory.length > 0} />
        ) : (
          <div className="grid grid-cols-2 gap-[10px]">
            {filtered.map((item) => (
              <SkinCard
                key={item.instanceId}
                item={item}
                selected={selectedSet.has(item.instanceId)}
                disabled={selection?.disabled === true || selection === null}
                onToggle={() => {
                  if (selection === null) return;
                  if (selection.disabled) return;
                  if (selectedSet.has(item.instanceId)) {
                    selection.onSelectionChange(
                      selection.selectedIds.filter((x) => x !== item.instanceId),
                    );
                  } else {
                    selection.onSelectionChange([...selection.selectedIds, item.instanceId]);
                  }
                }}
              />
            ))}
          </div>
        )}
      </div>
      </aside>

      {/* Açma/kapama tab — dış kenara yapışık, ortada, ince dikey kulak */}
      <button
        type="button"
        onClick={toggle}
        aria-label={isOpen ? 'Envanteri kapat' : 'Envanteri aç'}
        className="absolute top-1/2 z-20 flex h-[64px] w-[22px] -translate-y-1/2 items-center justify-center rounded-r-[8px] transition-all hover:!w-[28px] hover:!brightness-110"
        style={{
          left: '100%',
          background: 'var(--color-accent)',
          color: '#fff',
          boxShadow: '2px 0 8px rgba(34,160,107,0.30)',
        }}
      >
        {isOpen ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
      </button>
    </div>
  );
}

function SkinCard({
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
  const rarity = item.skin.rarity;
  const color = RARITY_COLOR[rarity] ?? 'var(--color-label-secondary)';
  const haloRgb = RARITY_HALO_RGB[rarity] ?? '34, 160, 107';
  const fullName = `${item.skin.weapon} | ${item.skin.name}`;
  const isStattrak = item.skin.statTrak === true;

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      title={fullName}
      className={cn(
        'relative rounded-[14px] border p-[10px_10px_12px] text-left transition-all',
        disabled
          ? 'cursor-default opacity-100'
          : 'cursor-pointer hover:-translate-y-px hover:!border-[color:var(--color-accent)]',
      )}
      style={{
        background: 'var(--color-surface-primary)',
        borderColor: selected ? 'var(--color-accent)' : 'var(--color-border-default)',
        boxShadow: selected ? '0 0 0 1px var(--color-accent), 0 6px 16px rgba(34,160,107,0.18)' : 'none',
      }}
    >
      <span
        className="absolute left-[14px] right-[14px] top-0 h-[2px]"
        style={{ background: color }}
        aria-hidden
      />

      {selected && (
        <span
          className="absolute right-[8px] top-[8px] z-10 grid size-[22px] place-items-center rounded-[7px]"
          style={{
            background: 'var(--color-accent)',
            boxShadow: '0 2px 6px rgba(34,160,107,0.35)',
          }}
          aria-hidden
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--color-label-inverted)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-[12px]"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </span>
      )}

      <div
        className="grid h-[52px] place-items-center rounded-[8px]"
        style={{
          background: `radial-gradient(ellipse at center, rgba(${haloRgb}, 0.16), transparent 70%)`,
        }}
      >
        {item.skin.imageUrl !== '' ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.skin.imageUrl}
            alt={fullName}
            loading="lazy"
            className="size-full max-w-full object-contain"
          />
        ) : (
          <span className="text-[10px] uppercase" style={{ color: 'var(--color-label-tertiary)' }}>
            görsel yok
          </span>
        )}
      </div>

      <div
        className="mt-[6px] text-[9px] font-bold uppercase"
        style={{ letterSpacing: '0.08em', color }}
      >
        {RARITY_LABEL[rarity] ?? rarity}
        {isStattrak && <span> · ★ ST</span>}
      </div>

      <div
        className="mt-[2px] truncate text-[11px] font-bold leading-tight"
        style={{ color: 'var(--color-label-primary)' }}
      >
        {item.skin.weapon}
      </div>
      <div
        className="truncate text-[10px] font-medium leading-tight"
        style={{ color: 'var(--color-label-secondary)' }}
      >
        {item.skin.name}
      </div>

      <div
        className="mt-[6px] text-[12px] font-bold tabular-nums"
        style={{ color: 'var(--color-label-primary)' }}
      >
        {formatUsd(item.skin.priceCC)}
      </div>
    </button>
  );
}

function SkeletonGrid() {
  return (
    <div className="grid grid-cols-2 gap-[10px]">
      {Array.from({ length: 8 }).map((_, i) => (
        <div
          key={i}
          className="h-[136px] animate-pulse rounded-[14px] border"
          style={{
            background: 'var(--color-surface-tertiary)',
            borderColor: 'var(--color-border-subtle)',
          }}
        />
      ))}
    </div>
  );
}

function EmptyState({ hasAny }: { hasAny: boolean }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-2 py-8 text-center">
      <div
        className="grid size-12 place-items-center rounded-full"
        style={{ background: 'var(--color-surface-tertiary)' }}
      >
        <PackageOpen className="size-5" style={{ color: 'var(--color-label-tertiary)' }} aria-hidden />
      </div>
      <div>
        <div
          className="text-[13px] font-semibold"
          style={{ color: 'var(--color-label-primary)' }}
        >
          {hasAny ? 'Sonuç yok' : 'Envanterin boş'}
        </div>
        <div className="mt-[2px] text-[11px]" style={{ color: 'var(--color-label-tertiary)' }}>
          {hasAny ? 'Farklı filtre veya arama dene.' : 'Kasa aç ya da mağazadan skin al.'}
        </div>
      </div>
      {!hasAny && (
        <div className="flex gap-2">
          <Link
            href="/games/case-opening"
            className="inline-flex items-center gap-[6px] rounded-full px-3 py-[6px] text-[11px] font-bold transition hover:!brightness-110"
            style={{
              background: 'var(--color-accent)',
              color: 'var(--color-label-inverted)',
            }}
          >
            <PackageOpen className="size-3" aria-hidden />
            Kasa aç
          </Link>
          <Link
            href="/inventory"
            className="inline-flex items-center gap-[6px] rounded-full border-[1.5px] border-dashed px-3 py-[6px] text-[11px] font-bold transition hover:!border-solid hover:!text-[color:var(--color-label-primary)]"
            style={{
              borderColor: 'var(--color-border-default)',
              color: 'var(--color-label-secondary)',
            }}
          >
            <ShoppingBag className="size-3" aria-hidden />
            Envanter
          </Link>
        </div>
      )}
    </div>
  );
}
