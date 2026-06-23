'use client';

import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import type { UpgraderPoolItem } from './upgrader-pool.generated';

/**
 * Global zustand store for the live skin pool. Pulled from /api/skins/pool
 * on first mount; subsequent consumers share the same array.
 *
 * 15k items × ~150B JSON ≈ 600KB gzipped — fetched once per session and
 * kept in memory so all pages (upgrader, contracts, future game pages)
 * share the same source of truth.
 */
interface SkinPoolState {
  items: UpgraderPoolItem[];
  byId: Map<string, UpgraderPoolItem>;
  loading: boolean;
  error: string | null;
  loadedAt: number | null;
  load: () => Promise<void>;
}

const STALE_MS = 5 * 60 * 1000;

export const useSkinPoolStore = create<SkinPoolState>((set, get) => ({
  items: [],
  byId: new Map(),
  loading: false,
  error: null,
  loadedAt: null,
  load: async () => {
    const s = get();
    if (s.loading) return;
    if (s.loadedAt !== null && Date.now() - s.loadedAt < STALE_MS) return;
    set({ loading: true, error: null });
    try {
      const res = await fetch('/api/skins/pool');
      if (!res.ok) throw new Error(`${res.status}`);
      const json = (await res.json()) as { ok: boolean; items: UpgraderPoolItem[] };
      const items = json.items;
      const byId = new Map(items.map((it) => [it.id, it] as const));
      set({ items, byId, loading: false, loadedAt: Date.now() });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set({ loading: false, error: message });
    }
  },
}));

/**
 * Convenience hook: triggers the fetch on first use and returns the live
 * pool. Returns an empty array until the first response lands; downstream
 * components should handle the empty state.
 */
export function useSkinPool(): {
  items: UpgraderPoolItem[];
  byId: Map<string, UpgraderPoolItem>;
  loading: boolean;
  error: string | null;
} {
  const items = useSkinPoolStore((s) => s.items);
  const byId = useSkinPoolStore((s) => s.byId);
  const loading = useSkinPoolStore((s) => s.loading);
  const error = useSkinPoolStore((s) => s.error);
  const load = useSkinPoolStore((s) => s.load);

  useEffect(() => {
    void load();
  }, [load]);

  return useMemo(() => ({ items, byId, loading, error }), [items, byId, loading, error]);
}
