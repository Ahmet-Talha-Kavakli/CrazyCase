'use client';

import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { GAMES, type GameMeta } from '@/lib/games';
import { GameTile } from './game-tile';

const COL = {
  surface:   '#13161c',
  surface2:  '#0f1217',
  border:    'rgba(255,255,255,0.06)',
  textHi:    'rgba(255,255,255,0.96)',
  text:      'rgba(255,255,255,0.78)',
  textLo:    'rgba(255,255,255,0.5)',
  textXLo:   'rgba(255,255,255,0.36)',
  accent:    '#10b981',
  accentDim: 'rgba(16,185,129,0.18)',
} as const;

type CategoryFilter = 'all' | GameMeta['category'];

const CATEGORY_LABELS: Record<CategoryFilter, string> = {
  all: 'Tümü',
  core: 'Core',
  crash: 'Crash',
  classic: 'Klasik',
  battle: 'Battle',
  multiplayer: 'Multiplayer',
};

const CATEGORIES: CategoryFilter[] = ['all', 'core', 'crash', 'classic', 'battle', 'multiplayer'];

export function GamesHub() {
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GAMES.filter((g) => {
      if (category !== 'all' && g.category !== category) return false;
      if (q !== '') {
        const haystack = `${g.name} ${g.altName ?? ''} ${g.tagline}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [category, query]);

  const countsByCategory = useMemo(() => {
    const out: Record<CategoryFilter, number> = {
      all: GAMES.length,
      core: 0, crash: 0, classic: 0, battle: 0, multiplayer: 0,
    };
    for (const g of GAMES) out[g.category]++;
    return out;
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-4 px-4 pb-12 pt-4 sm:px-6">
      {/* Header — single line, no marketing copy */}
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-[28px] font-semibold tracking-tight" style={{ color: COL.textHi }}>
          Oyunlar
        </h1>
        <span className="text-[12px] tabular-nums" style={{ color: COL.textLo }}>
          {GAMES.length} mod
        </span>
      </div>

      {/* Filter bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Category chips */}
        <div className="flex gap-1 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
          {CATEGORIES.map((c) => {
            const active = c === category;
            const count = countsByCategory[c];
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                className="shrink-0 rounded-md border px-3 py-1.5 text-[12px] font-semibold transition-colors"
                style={{
                  borderColor: active ? COL.accent : COL.border,
                  background: active ? COL.accentDim : 'transparent',
                  color: active ? COL.accent : COL.textLo,
                }}
              >
                {CATEGORY_LABELS[c]}
                <span className="ml-1.5 tabular-nums" style={{
                  color: active ? COL.accent : COL.textXLo,
                  opacity: active ? 0.7 : 1,
                }}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search */}
        <div className="relative lg:w-[260px]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
            style={{ color: COL.textXLo }}
            aria-hidden
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Oyun ara…"
            className="h-10 w-full rounded-md border bg-transparent pl-10 pr-3 text-[13px] outline-none focus:border-white/30"
            style={{
              borderColor: COL.border,
              color: COL.textHi,
            }}
          />
        </div>
      </div>

      {/* Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-lg border px-4 py-12 text-center" style={{
          borderColor: COL.border, background: COL.surface,
        }}>
          <div className="text-[13px] font-semibold" style={{ color: COL.textHi }}>
            Sonuç bulunamadı
          </div>
          <div className="mt-1 text-[12px]" style={{ color: COL.textLo }}>
            Farklı kategori ya da arama dene.
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
          {filtered.map((g) => (
            <GameTile key={g.slug} game={g} />
          ))}
        </div>
      )}
    </div>
  );
}
