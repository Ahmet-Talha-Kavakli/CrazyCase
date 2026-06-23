'use client';

import { type UpgraderPoolItem, RARITY_META } from '@/lib/upgrader-pool.generated';
import { formatUsd } from '@/lib/format';

interface Props {
  item: UpgraderPoolItem;
  reachable?: boolean;
  selected?: boolean;
  onClick?: () => void;
}

export function SkinTile({ item, reachable = true, selected = false, onClick }: Props) {
  const rarity = RARITY_META[item.rarity];
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!reachable || onClick === undefined}
      data-selected={selected}
      data-reachable={reachable}
      className="upgrader-tile"
      style={{
        background: `linear-gradient(160deg, ${rarity.color}24 0%, rgba(20,18,38,0.94) 70%)`,
        borderColor: selected ? rarity.color : 'rgba(255,255,255,0.06)',
      }}
      aria-label={`${item.displayName} — ${formatUsd(BigInt(item.priceCC))}`}
    >
      <div className="upgrader-tile__bar" style={{ background: rarity.color }} />
      <div className="upgrader-tile__image">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.image} alt="" loading="lazy" decoding="async" />
      </div>
      <div className="upgrader-tile__meta">
        <span className="upgrader-tile__name">{item.displayName}</span>
        <span className="upgrader-tile__price">{formatUsd(BigInt(item.priceCC))}</span>
      </div>
    </button>
  );
}
