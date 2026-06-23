'use client';

import { X } from 'lucide-react';
import { type UpgraderPoolItem, RARITY_META } from '@/lib/upgrader-pool.generated';

interface Props {
  slots: (UpgraderPoolItem | null)[];
  onRemoveSlot: (index: number) => void;
  /** Phase: spinning hides remove buttons. */
  disabled?: boolean;
}

export function SlotGrid({ slots, onRemoveSlot, disabled = false }: Props) {
  return (
    <div className="contracts-slots">
      {slots.map((slot, i) => {
        if (slot === null) {
          return (
            <div key={i} className="contracts-slot contracts-slot--empty" data-index={i + 1}>
              <span className="contracts-slot__num">{i + 1}</span>
            </div>
          );
        }
        const rarity = RARITY_META[slot.rarity];
        return (
          <div
            key={i}
            className="contracts-slot contracts-slot--filled"
            style={{
              background: `linear-gradient(160deg, ${rarity.color}26 0%, rgba(20,18,38,0.95) 70%)`,
              borderColor: rarity.color,
            }}
          >
            <div className="contracts-slot__bar" style={{ background: rarity.color }} />
            <div className="contracts-slot__img">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={slot.image} alt="" loading="lazy" />
            </div>
            <div className="contracts-slot__price">
              ${(slot.priceCC / 100).toFixed(2)}
            </div>
            {!disabled && (
              <button
                type="button"
                onClick={() => onRemoveSlot(i)}
                className="contracts-slot__remove"
                aria-label="Slottan çıkar"
              >
                <X size={12} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
