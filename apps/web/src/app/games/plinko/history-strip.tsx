'use client';

import { plinkoTier } from '@crazycase/game-plinko';

export interface HistoryItem {
  id: number;
  multiplier: number;
}

interface Props {
  items: HistoryItem[];
}

const TIER_BG: Record<ReturnType<typeof plinkoTier>, string> = {
  red: '#dc2626',
  orange: '#ea580c',
  yellow: '#f5b300',
  green: '#16a34a',
  blue: '#2861ff',
};
const TIER_FG: Record<ReturnType<typeof plinkoTier>, string> = {
  red: '#fff', orange: '#fff', yellow: '#3a1f00', green: '#fff', blue: '#fff',
};

function formatMult(m: number): string {
  if (m >= 10) return m.toFixed(0);
  if (m >= 1) return m.toFixed(1);
  return m.toFixed(2).replace(/0$/, '');
}

export function HistoryStrip({ items }: Props) {
  if (items.length === 0) {
    return (
      <div
        className="flex items-center gap-2 text-[11px] font-semibold uppercase"
        style={{ letterSpacing: '0.10em', color: 'var(--color-label-tertiary)' }}
      >
        <span
          className="inline-grid size-[24px] place-items-center rounded-full text-[12px]"
          style={{
            background: 'var(--color-surface-primary)',
            border: '1px solid var(--color-border-subtle)',
            color: 'var(--color-label-secondary)',
          }}
        >
          ↻
        </span>
        İlk drop bekleniyor…
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-start gap-1.5">
      {items.slice(0, 40).map((it) => {
        const tier = plinkoTier(it.multiplier);
        return (
          <span
            key={it.id}
            className="grid h-[28px] min-w-[44px] place-items-center rounded-[7px] px-2 text-[11px] font-bold tabular-nums"
            style={{
              background: TIER_BG[tier],
              color: TIER_FG[tier],
              boxShadow: '0 2px 6px rgba(20,25,35,0.10)',
            }}
          >
            {formatMult(it.multiplier)}×
          </span>
        );
      })}
    </div>
  );
}
