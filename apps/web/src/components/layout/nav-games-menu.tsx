'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpCircle, Bomb, Building2, ChevronDown, CircleDot, Coins, Dices,
  FileText, Flame, MoveDown, Package, Swords, TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import { PLAYABLE_GAMES, type GameMeta } from '@/lib/games';

const ICON: Record<string, LucideIcon> = {
  'case-opening': Package,
  'case-battles': Swords,
  'crash': TrendingUp,
  'coinflip': Coins,
  'roulette': CircleDot,
  'mines': Bomb,
  'tower': Building2,
  'plinko': MoveDown,
  'dice': Dices,
  'upgrader': ArrowUpCircle,
  'contracts': FileText,
  'lava': Flame,
};

/** Display order + label per category column. */
const CATEGORIES: Array<{ key: GameMeta['category']; label: string; tint: string }> = [
  { key: 'core',        label: 'Core',        tint: '#f5b300' },
  { key: 'crash',       label: 'Crash',       tint: '#ef4444' },
  { key: 'battle',      label: 'Battle',      tint: '#0a84ff' },
  { key: 'classic',     label: 'Classic',     tint: '#30d158' },
];

interface Props {
  /** Whether the menu trigger thinks it's the active section (path starts with /games). */
  active: boolean;
}

/**
 * Apple-style hover popover. Opens on pointer-enter, closes on pointer-leave
 * with a small grace delay so the user can move into the panel without it
 * collapsing under them. Click trigger toggles for keyboard / touch.
 */
export function NavGamesMenu({ active }: Props) {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<number | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const cancelClose = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };
  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => setOpen(false), 140);
  };

  // Click outside / Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((v) => !v)}
        // Hover handlers live ONLY on the trigger + the panel — not on the
        // wrapper — so that the absolute-positioned panel's bounding area
        // doesn't accidentally count as "hovering Oyunlar" when the cursor
        // is elsewhere in the row / content area.
        onPointerEnter={() => { cancelClose(); setOpen(true); }}
        onPointerLeave={scheduleClose}
        aria-label="Oyunlar menüsü"
        className="inline-flex size-6 items-center justify-center rounded-[6px] transition-colors hover:bg-[color:var(--color-surface-secondary)]"
        style={{
          color: active || open ? 'var(--color-accent)' : 'var(--color-label-tertiary)',
        }}
      >
        <ChevronDown
          size={14}
          className="transition-transform"
          style={{ transform: open ? 'rotate(90deg)' : 'rotate(-90deg)' }}
          aria-hidden
        />
      </button>

      {/* Popover panel.
          Opens leftward (right-full mr-3). Hover handlers on the panel match
          the trigger's so the user can move from trigger into the panel
          without it collapsing under the cursor. */}
      <div
        // Wrapper is pointer-events-none always; inner panel toggles its own
        // pointer-events with `open`. Without this, the (visually-invisible
        // when open=false) inner panel was still hit-testing clicks — which
        // sat across the rows below it in the sidebar (Ana sayfa, Battle
        // Pass, Görevler, Liderlik), forwarding their clicks to the wrong
        // game link inside the panel.
        className="pointer-events-none absolute right-full top-1/2 z-50 mr-3 w-[680px] max-w-[calc(100vw-300px)]"
        style={{
          opacity: open ? 1 : 0,
          transform: `translate(${open ? '0' : '6px'}, -50%)`,
          transition: 'opacity 180ms ease, transform 180ms cubic-bezier(0.34,1.2,0.64,1)',
          // Hard hide when closed — guards against any stray hit-test from
          // child elements with their own pointer-events: auto.
          visibility: open ? 'visible' : 'hidden',
        }}
        aria-hidden={!open}
        onPointerEnter={() => { cancelClose(); }}
        onPointerLeave={scheduleClose}
      >
        <div
          className={`${open ? 'pointer-events-auto' : 'pointer-events-none'} overflow-hidden rounded-[18px] border shadow-2xl backdrop-blur-2xl backdrop-saturate-150`}
          style={{
            // Near-opaque so page text behind doesn't bleed through, but still
            // benefits from backdrop-blur on the thin transparent edge.
            background: 'var(--color-surface-elevated)',
            borderColor: 'var(--color-separator)',
            boxShadow: '0 24px 64px -12px rgba(0,0,0,0.22), 0 8px 24px -8px rgba(0,0,0,0.12), 0 0 0 0.5px rgba(255,255,255,0.04)',
          }}
        >
          <div className="grid grid-cols-4 gap-0 divide-x"
            style={{ borderColor: 'var(--color-separator)' }}>
            {CATEGORIES.map((cat) => {
              const games = PLAYABLE_GAMES.filter((g) => g.category === cat.key);
              if (games.length === 0) return (
                <div key={cat.key} className="p-4">
                  <ColumnHeader label={cat.label} tint={cat.tint} />
                  <p className="mt-2 text-[11px]" style={{ color: 'var(--color-label-tertiary)' }}>
                    Yakında
                  </p>
                </div>
              );
              return (
                <div key={cat.key} className="flex flex-col gap-1 p-4"
                  style={{ borderColor: 'var(--color-separator)' }}>
                  <ColumnHeader label={cat.label} tint={cat.tint} />
                  <div className="mt-2 flex flex-col gap-0.5">
                    {games.map((g) => {
                      const Icon = ICON[g.slug] ?? Package;
                      return (
                        <Link
                          key={g.slug}
                          href={`/games/${g.slug}`}
                          onClick={() => setOpen(false)}
                          className="group flex items-center gap-2.5 rounded-[10px] px-2 py-1.5 transition-colors hover:bg-[color:var(--color-surface-secondary)]"
                        >
                          <span
                            className="flex size-7 shrink-0 items-center justify-center rounded-[8px] transition-transform group-hover:scale-105"
                            style={{
                              background: `color-mix(in srgb, ${cat.tint} 14%, var(--color-surface-tertiary))`,
                              color: cat.tint,
                            }}
                          >
                            <Icon size={14} strokeWidth={2.2} />
                          </span>
                          <span className="flex flex-col">
                            <span className="text-[12px] font-semibold leading-tight"
                              style={{ color: 'var(--color-label-primary)' }}>
                              {g.name}
                            </span>
                            <span className="text-[10px] leading-tight"
                              style={{ color: 'var(--color-label-tertiary)' }}>
                              {g.tagline}
                            </span>
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer — full grid link */}
          <Link
            href="/games"
            onClick={() => setOpen(false)}
            className="flex items-center justify-between border-t px-4 py-2.5 text-[12px] font-semibold transition-colors hover:bg-[color:var(--color-surface-secondary)]"
            style={{
              borderColor: 'var(--color-separator)',
              color: 'var(--color-accent)',
            }}
          >
            Tüm oyunları gör
            <span aria-hidden>→</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

function ColumnHeader({ label, tint }: { label: string; tint: string }) {
  return (
    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.10em]"
      style={{ color: 'var(--color-label-tertiary)' }}>
      <span className="inline-block size-1.5 rounded-full" style={{ background: tint }} />
      {label}
    </div>
  );
}
