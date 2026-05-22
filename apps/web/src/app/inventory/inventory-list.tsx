'use client';

import { useEffect } from 'react';
import { useWallet } from '@/lib/store';
import { ccToUsd, formatCC, rarityColor, rarityLabel } from '@/lib/format';

export function InventoryList() {
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const inventory = useWallet((s) => s.inventory);
  const sellInventoryItem = useWallet((s) => s.sellInventoryItem);

  useEffect(() => {
    initialiseIfNeeded();
  }, [initialiseIfNeeded]);

  if (inventory.length === 0) {
    return (
      <div className="rounded-[--radius-lg] border border-dashed border-[color:var(--color-separator)] py-16 text-center text-[color:var(--color-label-secondary)]">
        Henüz skin yok. Bir kasa açtığında buraya gelirler.
      </div>
    );
  }

  return (
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {inventory.map((item) => {
        const color = rarityColor(item.skin.rarity);
        const price = BigInt(item.skin.priceCC);
        return (
          <li
            key={item.instanceId}
            className="overflow-hidden rounded-[--radius-md] border bg-[color:var(--color-surface-secondary)] p-3"
            style={{ borderColor: `${color}55` }}
          >
            <div
              className="mb-3 aspect-square rounded-[--radius-sm]"
              style={{
                background: `radial-gradient(circle at 50% 40%, ${color}55, transparent 70%), var(--color-surface-tertiary)`,
              }}
            />
            <div
              className="text-[10px] font-semibold uppercase tracking-wider"
              style={{ color }}
            >
              {rarityLabel(item.skin.rarity)}
            </div>
            <div className="mt-0.5 text-sm font-medium text-[color:var(--color-label-primary)]">
              {item.skin.name}
            </div>
            <div className="text-xs text-[color:var(--color-label-tertiary)]">
              {formatCC(price)} CC · {ccToUsd(price)}
            </div>
            <button
              type="button"
              onClick={() => sellInventoryItem(item.instanceId)}
              className="mt-3 w-full rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] py-1.5 text-xs font-medium text-[color:var(--color-label-primary)] hover:bg-[color:var(--color-surface-primary)]"
            >
              Sat
            </button>
          </li>
        );
      })}
    </ul>
  );
}
