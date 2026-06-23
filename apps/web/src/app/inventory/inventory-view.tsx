'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown, ArrowUp, ArrowUpRight, Check, ExternalLink, Lock, Package,
  Search, Sparkles, X, Wallet,
} from 'lucide-react';
import type { InventoryItem, InventoryListResult } from '@/lib/inventory';
import { formatUsd } from '@/lib/format';
import {
  RARITY_COLOR, RARITY_GLOW_RGB, RARITY_LABEL, RARITY_ORDER,
} from '../games/case-opening/rarity';
import { InventoryCard } from './inventory-card';

interface Props {
  initial: InventoryListResult;
  username: string;
}

type SortKey = 'value_desc' | 'value_asc' | 'newest' | 'oldest';

const SORT_LABELS: Record<SortKey, string> = {
  value_desc: 'Değer ↓',
  value_asc:  'Değer ↑',
  newest:     'En yeni',
  oldest:     'En eski',
};

type RarityFilter = 'all' | keyof typeof RARITY_COLOR;

export function InventoryView({ initial }: Props) {
  const [items, setItems] = useState<InventoryItem[]>(initial.items);
  const [totals, setTotals] = useState<{ available: { count: number; valueCc: string }; locked: { count: number; valueCc: string }; totalValueCc: string }>({
    available: initial.available,
    locked: initial.locked,
    totalValueCc: initial.totalValueCc,
  });

  // UI state
  const [query, setQuery] = useState('');
  const [rarity, setRarity] = useState<RarityFilter>('all');
  const [showLocked, setShowLocked] = useState(false);
  const [sort, setSort] = useState<SortKey>('value_desc');
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sellingIds, setSellingIds] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toast, setToast] = useState<{ kind: 'win' | 'err'; text: string } | null>(null);

  // Auto-clear toast
  useEffect(() => {
    if (toast === null) return;
    const t = window.setTimeout(() => setToast(null), 3_000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Filter + sort pipeline runs in-memory; server already gave us the full list.
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = items.filter((it) => {
      if (!showLocked && it.status !== 'available') return false;
      if (rarity !== 'all' && it.rarity !== rarity) return false;
      if (q !== '') {
        const hay = `${it.name} ${it.weapon ?? ''} ${it.finish ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    list = [...list].sort((a, b) => {
      switch (sort) {
        case 'value_desc': return Number(BigInt(b.valueCc) - BigInt(a.valueCc));
        case 'value_asc':  return Number(BigInt(a.valueCc) - BigInt(b.valueCc));
        case 'oldest':     return a.acquiredAt.localeCompare(b.acquiredAt);
        case 'newest':
        default:           return b.acquiredAt.localeCompare(a.acquiredAt);
      }
    });
    return list;
  }, [items, query, rarity, showLocked, sort]);

  // Selection helpers
  const toggleOne = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);
  const selectAllVisible = () => {
    const ids = visible.filter((it) => it.status === 'available').map((it) => it.id);
    setSelected(new Set(ids));
  };
  const clearSelection = () => setSelected(new Set());

  const selectedTotal = useMemo(() => {
    let sum = 0n;
    for (const it of items) {
      if (selected.has(it.id)) sum += BigInt(it.valueCc);
    }
    return sum;
  }, [items, selected]);

  // Sell — single or bulk. Calls the unified /api/inventory/sell endpoint.
  const sell = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    setSellingIds(new Set(ids));
    try {
      const res = await fetch('/api/inventory/sell', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inventoryIds: ids }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setToast({ kind: 'err', text: data.error ?? 'Satış başarısız.' });
        return;
      }
      // Optimistic remove from local list.
      const sold = new Set(ids);
      setItems((prev) => prev.filter((it) => !sold.has(it.id)));
      const credited = BigInt(data.creditedCc ?? data.totalCreditedCc ?? '0');
      // Recompute aggregates locally.
      setTotals((t) => {
        const availValue = BigInt(t.available.valueCc) - credited;
        return {
          available: {
            count: Math.max(0, t.available.count - ids.length),
            valueCc: (availValue < 0n ? 0n : availValue).toString(),
          },
          locked: t.locked,
          totalValueCc: (BigInt(t.totalValueCc) - credited).toString(),
        };
      });
      setToast({
        kind: 'win',
        text: ids.length === 1
          ? `Satıldı: +${formatUsd(credited)}`
          : `${ids.length} skin satıldı: +${formatUsd(credited)}`,
      });
      clearSelection();
      setConfirmOpen(false);
      // Wallet topbar polls every 6s; new balance shows up there shortly.
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Ağ hatası.' });
    } finally {
      setSellingIds(new Set());
    }
  }, []);

  const exitSelectMode = () => { setSelectMode(false); clearSelection(); };

  // Convert visible rarity set so the chip row only offers rarities we have.
  const presentRarities = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) set.add(it.rarity);
    return RARITY_ORDER.filter((r) => set.has(r));
  }, [items]);

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6">
      {/* ─────── Hero ─────── */}
      <Hero
        username=""
        totalValueCc={totals.totalValueCc}
        availableCount={totals.available.count}
        availableValueCc={totals.available.valueCc}
        lockedCount={totals.locked.count}
        lockedValueCc={totals.locked.valueCc}
      />

      {/* ─────── Filter bar ─────── */}
      <section className="flex flex-wrap items-center gap-3">
        {/* Search */}
        <div className="relative min-w-[200px] flex-1 sm:max-w-[360px]">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--color-label-tertiary)' }}
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Skin ara…"
            className="h-10 w-full rounded-[10px] border pl-9 pr-3 text-[13px] outline-none focus:!border-[color:var(--color-accent)]"
            style={{
              background: 'var(--color-surface-tertiary)',
              borderColor: 'var(--color-border-default)',
              color: 'var(--color-label-primary)',
            }}
          />
        </div>

        {/* Sort */}
        <div className="relative">
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="h-10 appearance-none rounded-[10px] border pl-3 pr-8 text-[13px] font-semibold outline-none focus:!border-[color:var(--color-accent)]"
            style={{
              background: 'var(--color-surface-tertiary)',
              borderColor: 'var(--color-border-default)',
              color: 'var(--color-label-primary)',
            }}
          >
            {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
              <option key={k} value={k}>{SORT_LABELS[k]}</option>
            ))}
          </select>
          {sort.includes('desc') || sort === 'newest'
            ? <ArrowDown size={12} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2"
                style={{ color: 'var(--color-label-tertiary)' }} />
            : <ArrowUp size={12} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2"
                style={{ color: 'var(--color-label-tertiary)' }} />
          }
        </div>

        {/* Locked toggle */}
        {totals.locked.count > 0 && (
          <button
            type="button"
            onClick={() => setShowLocked((v) => !v)}
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border px-3 text-[12px] font-bold transition-colors"
            style={{
              background: showLocked ? 'var(--color-warning-soft)' : 'var(--color-surface-tertiary)',
              borderColor: showLocked ? 'var(--color-warning)' : 'var(--color-border-default)',
              color: showLocked ? 'var(--color-warning)' : 'var(--color-label-secondary)',
            }}
          >
            <Lock size={12} /> Kilitliler · {totals.locked.count}
          </button>
        )}

        {/* Spacer */}
        <div className="flex-1" />

        {/* Select mode */}
        {!selectMode ? (
          <button
            type="button"
            onClick={() => setSelectMode(true)}
            disabled={totals.available.count === 0}
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-bold transition-colors disabled:opacity-40"
            style={{
              background: 'var(--color-surface-tertiary)',
              borderColor: 'var(--color-border-default)',
              color: 'var(--color-label-primary)',
            }}
          >
            <Check size={14} /> Çoklu sat
          </button>
        ) : (
          <button
            type="button"
            onClick={exitSelectMode}
            className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-bold transition-colors"
            style={{
              background: 'var(--color-surface-tertiary)',
              borderColor: 'var(--color-border-default)',
              color: 'var(--color-label-secondary)',
            }}
          >
            <X size={14} /> Vazgeç
          </button>
        )}
      </section>

      {/* Rarity chips */}
      {presentRarities.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          <RarityChip active={rarity === 'all'} tint="#7e8593" onClick={() => setRarity('all')}>
            Tümü
          </RarityChip>
          {presentRarities.map((r) => (
            <RarityChip
              key={r}
              tint={RARITY_COLOR[r]}
              active={rarity === r}
              onClick={() => setRarity(r as RarityFilter)}
            >
              {RARITY_LABEL[r] ?? r}
            </RarityChip>
          ))}
        </div>
      )}

      {/* ─────── Grid ─────── */}
      {visible.length === 0 ? (
        <EmptyState totalAvailable={totals.available.count} />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {visible.map((it) => (
            <InventoryCard
              key={it.id}
              item={it}
              selectMode={selectMode}
              selected={selected.has(it.id)}
              busy={sellingIds.has(it.id)}
              onToggle={() => toggleOne(it.id)}
              onSell={() => void sell([it.id])}
            />
          ))}
        </div>
      )}

      {/* ─────── Bulk-select sticky toolbar ─────── */}
      {selectMode && selected.size > 0 && (
        <div
          className="sticky bottom-4 z-30 mx-auto flex w-full max-w-3xl items-center justify-between gap-3 rounded-[14px] border px-4 py-3 shadow-2xl"
          style={{
            background: 'var(--color-surface-elevated)',
            borderColor: 'var(--color-accent)',
            boxShadow: '0 16px 40px rgba(0,0,0,0.45)',
            animation: 'cc-inv-rise 240ms cubic-bezier(0.34,1.56,0.64,1)',
          }}
        >
          <div className="flex flex-col">
            <span className="text-[11px] font-bold uppercase tracking-[0.10em]"
              style={{ color: 'var(--color-label-tertiary)' }}>
              Seçili
            </span>
            <span className="text-[18px] font-extrabold tabular-nums"
              style={{ color: 'var(--color-label-primary)' }}>
              {selected.size} skin · {formatUsd(selectedTotal)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={selectAllVisible}
              className="text-[12px] font-bold transition-colors hover:underline"
              style={{ color: 'var(--color-label-secondary)' }}
            >
              Tümünü seç
            </button>
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] px-4 text-[13px] font-extrabold text-white shadow-[0_4px_12px_rgba(34,197,94,0.35)]"
              style={{ background: 'linear-gradient(135deg, #22c55e, #15803d)' }}
            >
              <Wallet size={14} /> Sat · {formatUsd(selectedTotal)}
            </button>
          </div>
          <style jsx>{`
            @keyframes cc-inv-rise {
              0%   { opacity: 0; transform: translateY(20px) scale(0.98); }
              100% { opacity: 1; transform: translateY(0) scale(1); }
            }
          `}</style>
        </div>
      )}

      {/* Bulk confirm modal */}
      {confirmOpen && (
        <BulkConfirm
          count={selected.size}
          total={selectedTotal}
          busy={sellingIds.size > 0}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => void sell(Array.from(selected))}
        />
      )}

      {/* Toast */}
      {toast !== null && <Toast kind={toast.kind} text={toast.text} />}
    </div>
  );
}

/* ─────── Hero ─────── */

const HERO_COL = {
  border:    'rgba(255,255,255,0.06)',
  borderHi:  'rgba(255,255,255,0.14)',
  textHi:    'rgba(255,255,255,0.96)',
  text:      'rgba(255,255,255,0.78)',
  textLo:    'rgba(255,255,255,0.5)',
  textXLo:   'rgba(255,255,255,0.36)',
  accent:    '#10b981',
  accentDim: 'rgba(16,185,129,0.18)',
} as const;

function Hero({
  totalValueCc, availableCount, availableValueCc, lockedCount, lockedValueCc,
}: {
  username: string;
  totalValueCc: string;
  availableCount: number;
  availableValueCc: string;
  lockedCount: number;
  lockedValueCc: string;
}) {
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <section className="relative overflow-hidden rounded-2xl border" style={{
      borderColor: HERO_COL.border, background: '#13161c', minHeight: 260,
    }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/scenes/inventory-hero.jpg"
        alt=""
        aria-hidden
        className="absolute inset-0 h-full w-full object-cover"
        style={{ opacity: 0.5, objectPosition: 'right center' }}
      />
      <div className="absolute inset-0" style={{
        background: 'linear-gradient(90deg, rgba(19,22,28,0.97) 0%, rgba(19,22,28,0.75) 45%, rgba(19,22,28,0.2) 100%)',
      }} />

      <div className="relative z-10 flex h-full min-h-[260px] flex-col justify-center gap-3 px-8 py-8 sm:px-10">
        <div className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: HERO_COL.accent }}>
          Envanter · Toplam Değer
        </div>
        <div className="text-[48px] font-semibold leading-none tabular-nums tracking-tight sm:text-[64px]" style={{
          color: HERO_COL.textHi,
          textShadow: '0 2px 24px rgba(0,0,0,0.55)',
        }}>
          {formatUsd(BigInt(totalValueCc))}
        </div>
        <div className="text-[13px]" style={{ color: HERO_COL.text }}>
          {availableCount + lockedCount} skin · {availableCount} satılabilir
          {lockedCount > 0 && <> · {lockedCount} kilitli</>}
        </div>

        <div className="mt-3 flex items-center gap-3">
          <button
            type="button"
            disabled
            title="V2'de Steam Trade Bot ile açılacak"
            className="inline-flex h-11 items-center gap-2 rounded-lg border px-5 text-[13px] font-semibold disabled:cursor-not-allowed"
            style={{
              borderColor: HERO_COL.borderHi,
              background: 'rgba(0,0,0,0.35)',
              color: HERO_COL.text,
            }}
          >
            <ExternalLink size={14} /> Steam&apos;e Çek
            <span className="ml-1 rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest" style={{
              borderColor: HERO_COL.border, color: HERO_COL.textLo,
            }}>
              V2
            </span>
          </button>

          {/* Inline small stats */}
          <div className="hidden items-center gap-4 sm:flex">
            <InlineStat label="Satılabilir" value={formatUsd(BigInt(availableValueCc))} accent />
            {lockedCount > 0 && (
              <InlineStat label="Kilitli" value={formatUsd(BigInt(lockedValueCc))} />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function InlineStat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex flex-col">
      <span className="text-[9px] font-semibold uppercase tracking-widest" style={{ color: HERO_COL.textXLo }}>
        {label}
      </span>
      <span className="text-[14px] font-semibold tabular-nums leading-tight" style={{
        color: accent === true ? HERO_COL.accent : HERO_COL.textHi,
      }}>
        {value}
      </span>
    </div>
  );
}

/* ─────── Rarity chip ─────── */

function RarityChip({
  active, tint, onClick, children,
}: {
  active: boolean;
  tint: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-[0.06em] transition-colors"
      style={{
        background: active ? `color-mix(in srgb, ${tint} 18%, transparent)` : 'var(--color-surface-tertiary)',
        borderColor: active ? tint : 'var(--color-border-default)',
        color: active ? tint : 'var(--color-label-secondary)',
      }}
    >
      <span className="inline-block size-1.5 rounded-full" style={{ background: tint }} />
      {children}
    </button>
  );
}

/* ─────── Empty state ─────── */

function EmptyState({ totalAvailable }: { totalAvailable: number }) {
  return (
    <div
      className="rounded-[14px] border-[1.5px] border-dashed p-12 text-center"
      style={{ borderColor: 'var(--color-border-default)' }}
    >
      <Package size={28} className="mx-auto mb-3" style={{ color: 'var(--color-label-tertiary)' }} />
      <div className="text-[15px] font-bold" style={{ color: 'var(--color-label-primary)' }}>
        {totalAvailable === 0 ? 'Henüz skin yok' : 'Filtreyle eşleşen skin yok'}
      </div>
      <div className="mt-1 text-[12px]" style={{ color: 'var(--color-label-tertiary)' }}>
        {totalAvailable === 0
          ? 'Bir kasa açtığında çıkan skinler burada görünür.'
          : 'Arama veya filtreyi değiştirmeyi dene.'}
      </div>
      {totalAvailable === 0 && (
        <a
          href="/games/case-opening"
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-[10px] px-4 text-[13px] font-bold text-white"
          style={{ background: 'var(--color-accent)' }}
        >
          <ArrowUpRight size={14} /> Kasa aç
        </a>
      )}
    </div>
  );
}

/* ─────── Bulk confirm modal ─────── */

function BulkConfirm({
  count, total, busy, onCancel, onConfirm,
}: {
  count: number;
  total: bigint;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-[420px] overflow-hidden rounded-[18px] border shadow-2xl"
        style={{ background: 'var(--color-surface-elevated)', borderColor: 'var(--color-separator)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.10em]"
            style={{ color: 'var(--color-label-tertiary)' }}>
            <Wallet size={12} /> Toplu Sat
          </div>
          <div className="mt-2 text-[20px] font-extrabold" style={{ color: 'var(--color-label-primary)' }}>
            {count} skin satılacak
          </div>
          <div className="mt-1 text-[13px]" style={{ color: 'var(--color-label-secondary)' }}>
            Cüzdana eklenecek:{' '}
            <span className="font-extrabold tabular-nums" style={{ color: 'var(--color-accent)' }}>
              {formatUsd(total)}
            </span>
          </div>
          <div className="mt-3 text-[11px]" style={{ color: 'var(--color-label-tertiary)' }}>
            Bu işlem geri alınamaz. Skinler envanterden kalıcı olarak çıkar.
          </div>
        </div>
        <div className="flex border-t" style={{ borderColor: 'var(--color-separator)' }}>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="flex flex-1 items-center justify-center py-4 text-[14px] font-bold transition-colors hover:bg-[color:var(--color-surface-secondary)]"
            style={{ color: 'var(--color-label-secondary)' }}
          >
            Vazgeç
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="flex flex-1 items-center justify-center gap-2 py-4 text-[14px] font-extrabold text-white disabled:opacity-60"
            style={{
              background: 'linear-gradient(135deg, #22c55e, #15803d)',
              borderLeft: '1px solid var(--color-separator)',
            }}
          >
            {busy ? 'Satılıyor…' : `Sat · ${formatUsd(total)}`}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─────── Toast ─────── */

function Toast({ kind, text }: { kind: 'win' | 'err'; text: string }) {
  const color = kind === 'win' ? 'var(--color-accent)' : 'var(--color-loss)';
  return (
    <div
      className="fixed bottom-6 left-1/2 z-[110] -translate-x-1/2"
      style={{ animation: 'cc-toast-pop 280ms cubic-bezier(0.34,1.56,0.64,1)' }}
    >
      <div
        className="flex items-center gap-2 rounded-full border px-4 py-2 text-[13px] font-bold shadow-2xl"
        style={{
          background: 'var(--color-surface-elevated)',
          borderColor: color,
          color,
        }}
      >
        <span className="inline-flex size-5 items-center justify-center rounded-full"
          style={{ background: color, color: 'var(--color-label-inverted)' }}>
          {kind === 'win' ? <Check size={12} strokeWidth={3} /> : <X size={12} strokeWidth={3} />}
        </span>
        {text}
      </div>
      <style jsx>{`
        @keyframes cc-toast-pop {
          0% { opacity: 0; transform: translate(-50%, 16px) scale(0.95); }
          100% { opacity: 1; transform: translate(-50%, 0) scale(1); }
        }
      `}</style>
    </div>
  );
}
