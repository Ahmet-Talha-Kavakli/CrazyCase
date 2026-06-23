'use client';

import { Check, Lock, Loader2, X } from 'lucide-react';
import type { InventoryItem } from '@/lib/inventory';
import { RARITY_COLOR, RARITY_GLOW_RGB } from '../games/case-opening/rarity';
import { formatUsd } from '@/lib/format';

interface Props {
  item: InventoryItem;
  /** Bulk-select mode (multi-sell toolbar active). */
  selectMode: boolean;
  /** True if this card is currently selected — used both for bulk mode and
   *  single-card hover-to-sell behaviour. */
  selected: boolean;
  onToggle: () => void;
  onSell: () => void;
  busy: boolean;
}

/**
 * Inventory tile.
 *
 * Default: just the skin. Clicking the card selects it, and the selected
 * state reveals a "Sat" button + a cancel X on the footer. A second click
 * (in single mode) acts on the visible card via the explicit button — we
 * don't sell-on-click to protect users from accidental sales.
 *
 * Bulk-select mode (selectMode=true): clicking only toggles selection; the
 * sticky toolbar handles the actual sell.
 */
export function InventoryCard({ item, selectMode, selected, onToggle, onSell, busy }: Props) {
  const rarity = (item.rarity as keyof typeof RARITY_COLOR) ?? 'consumer';
  const color = RARITY_COLOR[rarity] ?? '#7e8593';
  const rgb = RARITY_GLOW_RGB[rarity] ?? '120,120,120';
  const locked = item.status !== 'available';
  const interactable = !locked && !busy;
  const value = BigInt(item.valueCc);

  // Single-card action mode = "this card is selected and we're NOT in bulk mode".
  // In this mode the footer turns into a Sat / X action bar.
  const singleAction = selected && !selectMode && !locked;

  const handleClick = () => {
    if (!interactable) return;
    onToggle();
  };

  return (
    <div
      className="group relative flex flex-col overflow-hidden rounded-[14px] border transition-all"
      style={{
        background: `linear-gradient(180deg, rgba(${rgb},0.12) 0%, var(--color-surface-primary) 70%)`,
        borderColor: selected
          ? color
          : `rgba(${rgb},0.30)`,
        boxShadow: selected
          ? `0 0 0 2px ${color}, 0 8px 24px rgba(${rgb},0.30)`
          : 'none',
        opacity: locked ? 0.55 : 1,
        cursor: interactable ? 'pointer' : 'default',
      }}
      onClick={handleClick}
    >
      {/* Rarity stripe top */}
      <div
        className="absolute inset-x-0 top-0 h-[3px]"
        style={{ background: color }}
        aria-hidden
      />

      {/* Status badge — locked / stattrak / souvenir */}
      <div className="absolute left-2 top-2.5 z-10 flex flex-col gap-1">
        {locked && (
          <span
            className="inline-flex items-center gap-1 rounded-[6px] px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.10em]"
            style={{
              background: 'rgba(0,0,0,0.55)',
              color: 'var(--color-warning)',
              backdropFilter: 'blur(6px)',
            }}
          >
            <Lock size={9} /> {item.status === 'locked' ? 'Kilitli' : 'Beklemede'}
          </span>
        )}
        {item.isStattrak && (
          <span
            className="rounded-[6px] px-1.5 py-0.5 text-[9px] font-extrabold tracking-[0.06em]"
            style={{ background: '#cf6a32', color: '#fff' }}
          >
            ST™
          </span>
        )}
        {item.isSouvenir && (
          <span
            className="rounded-[6px] px-1.5 py-0.5 text-[9px] font-extrabold tracking-[0.06em]"
            style={{ background: '#ffd700', color: '#000' }}
          >
            ★
          </span>
        )}
      </div>

      {/* Bulk-mode select check (top-right). Single-action mode uses footer instead. */}
      {selectMode && (
        <div
          className="absolute right-2 top-2.5 z-10 flex size-6 items-center justify-center rounded-full transition-transform"
          style={{
            background: selected ? color : 'rgba(0,0,0,0.45)',
            border: `1.5px solid ${selected ? color : 'rgba(255,255,255,0.25)'}`,
            color: selected ? 'var(--color-label-inverted)' : 'transparent',
            transform: selected ? 'scale(1)' : 'scale(0.92)',
          }}
          aria-hidden
        >
          <Check size={12} strokeWidth={3} />
        </div>
      )}

      {/* Image stage */}
      <div className="relative flex h-[140px] items-center justify-center px-3 pt-5">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(ellipse 70% 60% at 50% 50%, rgba(${rgb},0.30) 0%, transparent 70%)`,
          }}
          aria-hidden
        />
        {item.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.imageUrl}
            alt={item.name}
            className="relative max-h-[110px] max-w-full object-contain transition-transform group-hover:scale-[1.06]"
            loading="lazy"
          />
        ) : (
          <div className="relative size-20 rounded-full"
            style={{ background: `rgba(${rgb},0.20)` }} />
        )}
      </div>

      {/* Meta */}
      <div className="flex flex-col gap-0.5 px-3 pb-2 pt-1">
        {item.weapon !== null && (
          <div
            className="truncate text-[10px] font-bold uppercase tracking-[0.08em]"
            style={{ color: 'var(--color-label-tertiary)' }}
            title={item.weapon}
          >
            {item.weapon}
          </div>
        )}
        <div
          className="truncate text-[13px] font-extrabold"
          style={{ color: 'var(--color-label-primary)' }}
          title={item.name}
        >
          {item.name}
        </div>
      </div>

      {/* Footer — collapsed (just value) or expanded (Sat + X) based on state.
          Single-action mode (clicked card outside bulk mode) shows the sell
          button so users get a clear, explicit action — never sell-on-click. */}
      <div
        className="mt-auto flex items-stretch border-t"
        style={{ borderColor: 'var(--color-border-default)' }}
      >
        {singleAction ? (
          <>
            {/* Cancel — collapses back to value-only */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggle();
              }}
              disabled={busy}
              aria-label="Vazgeç"
              className="flex items-center justify-center px-3 transition-colors hover:bg-[color:var(--color-surface-tertiary)] disabled:opacity-40"
              style={{ color: 'var(--color-label-tertiary)' }}
            >
              <X size={14} />
            </button>
            {/* Big confirm-style sell button — gradient, fills the row */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSell();
              }}
              disabled={busy}
              className="flex flex-1 items-center justify-center gap-1.5 border-l py-2 text-[12px] font-extrabold uppercase tracking-[0.06em] text-white transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60"
              style={{
                borderColor: 'var(--color-border-default)',
                background: 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)',
                animation: 'cc-inv-sell-pop 220ms cubic-bezier(0.34,1.56,0.64,1)',
              }}
            >
              {busy
                ? <><Loader2 size={12} className="animate-spin" /> Satılıyor</>
                : <>Sat · {formatUsd(value)}</>}
            </button>
          </>
        ) : (
          <div
            className="flex flex-1 items-center justify-center px-2 py-2 text-[13px] font-extrabold tabular-nums"
            style={{ color }}
          >
            {formatUsd(value)}
          </div>
        )}
      </div>

      <style jsx>{`
        @keyframes cc-inv-sell-pop {
          0%   { opacity: 0; transform: scaleY(0.7); }
          100% { opacity: 1; transform: scaleY(1); }
        }
      `}</style>
    </div>
  );
}
