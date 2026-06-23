'use client';

import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { type UpgraderPoolItem, RARITY_META } from '@/lib/upgrader-pool.generated';
import { SkinTile } from './skin-tile';

interface Props {
  pool: UpgraderPoolItem[];
  loading?: boolean;
  selectedTargetId: string | null;
  onSelectTarget: (id: string) => void;
  sourceCC: bigint;
  maxProbability: number;
  houseEdge: number;
}

type RarityFilter = 'all' | 'milspec' | 'restricted' | 'classified' | 'covert' | 'knife' | 'glove';

const RARITY_OPTIONS: { id: RarityFilter; label: string }[] = [
  { id: 'all',        label: 'Tümü' },
  { id: 'milspec',    label: 'Mil-Spec' },
  { id: 'restricted', label: 'Restricted' },
  { id: 'classified', label: 'Classified' },
  { id: 'covert',     label: 'Covert' },
  { id: 'knife',      label: 'Bıçak' },
  { id: 'glove',      label: 'Eldiven' },
];

export function SkinPool({
  pool,
  loading = false,
  selectedTargetId,
  onSelectTarget,
  sourceCC,
  maxProbability,
  houseEdge,
}: Props) {
  const [query, setQuery] = useState('');
  const [rarity, setRarity] = useState<RarityFilter>('all');
  const [reachableOnly, setReachableOnly] = useState<boolean>(true);

  function isReachable(it: UpgraderPoolItem): boolean {
    if (sourceCC <= 0n) return false;
    const t = BigInt(it.priceCC);
    if (t <= sourceCC) return false;
    const lhs = t * BigInt(Math.round(maxProbability * 10_000));
    const rhs = sourceCC * BigInt(Math.round(houseEdge * 10_000));
    return lhs >= rhs;
  }

  const items = useMemo<UpgraderPoolItem[]>(() => {
    const q = query.trim().toLowerCase();
    return pool.filter((it) => {
      if (rarity !== 'all' && it.rarity !== rarity) return false;
      if (q.length > 0 && !it.displayName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [query, rarity, pool]);

  const filtered = reachableOnly ? items.filter(isReachable) : items;
  // Cap render at 240 tiles — the live pool is ~15k, but the user only
  // looks at a few rows. Search + rarity filter narrow this further.
  const RENDER_CAP = 240;
  const visible = filtered.slice(0, RENDER_CAP);
  const overflow = filtered.length - visible.length;

  return (
    <div className="upgrader-pool">
      <div className="upgrader-pool__head">
        <div className="upgrader-pool__title">Skin havuzu</div>
        <div className="upgrader-pool__search">
          <Search size={14} aria-hidden />
          <input
            type="text"
            placeholder="Skin ara"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            spellCheck={false}
            autoCapitalize="none"
            autoComplete="off"
          />
        </div>
        <button
          type="button"
          data-active={reachableOnly}
          onClick={() => setReachableOnly((v) => !v)}
          className="upgrader-pool__reachable"
          aria-pressed={reachableOnly}
        >
          Sadece ulaşılabilir
        </button>
      </div>

      <div className="upgrader-pool__rarities">
        {RARITY_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            data-active={rarity === opt.id}
            onClick={() => setRarity(opt.id)}
            className="upgrader-pool__rarity"
            style={
              opt.id !== 'all' && rarity === opt.id
                ? {
                    background: `${RARITY_META[opt.id].color}24`,
                    borderColor: RARITY_META[opt.id].color,
                    color: RARITY_META[opt.id].color,
                  }
                : undefined
            }
          >
            {opt.label}
          </button>
        ))}
      </div>

      {loading && visible.length === 0 ? (
        <div className="upgrader-pool__empty">Skinler yükleniyor…</div>
      ) : visible.length === 0 ? (
        <div className="upgrader-pool__empty">
          {sourceCC <= 0n ? 'Önce kaynak seç.' : 'Bu fiyat aralığında hedef yok.'}
        </div>
      ) : (
        <>
          <div className="upgrader-pool__grid">
            {visible.map((it) => (
              <SkinTile
                key={it.id}
                item={it}
                selected={it.id === selectedTargetId}
                reachable={isReachable(it)}
                onClick={() => onSelectTarget(it.id)}
              />
            ))}
          </div>
          {overflow > 0 && (
            <div className="upgrader-pool__overflow">
              + {overflow.toLocaleString('tr-TR')} skin daha · daralt için arama ya da rarity filtrele
            </div>
          )}
        </>
      )}
    </div>
  );
}
