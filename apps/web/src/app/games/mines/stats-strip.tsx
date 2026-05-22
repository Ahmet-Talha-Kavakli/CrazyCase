'use client';

import { Bomb, Gem, Sparkles, TrendingUp } from 'lucide-react';
import { Text } from '@/components/ui/typography';

interface Props {
  currentMultiplier: number;
  nextMultiplier: number | null;
  safeReveals: number;
  mineCount: number;
  maxMultiplier: number;
}

export function StatsStrip({
  currentMultiplier,
  nextMultiplier,
  safeReveals,
  mineCount,
  maxMultiplier,
}: Props) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Stat
        icon={<TrendingUp className="h-3.5 w-3.5" aria-hidden />}
        label="Çarpan"
        value={`${currentMultiplier.toFixed(2)}×`}
        accent
      />
      <Stat
        icon={<Sparkles className="h-3.5 w-3.5" aria-hidden />}
        label="Sonraki"
        value={nextMultiplier !== null ? `${nextMultiplier.toFixed(2)}×` : '—'}
      />
      <Stat
        icon={<Gem className="h-3.5 w-3.5" aria-hidden />}
        label="Güvenli"
        value={`${safeReveals} / ${25 - mineCount}`}
      />
      <Stat
        icon={<Bomb className="h-3.5 w-3.5" aria-hidden />}
        label="Mayın · Maks"
        value={`${mineCount} · ${maxMultiplier.toFixed(2)}×`}
      />
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] px-3 py-2">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        <span className="text-[color:var(--color-label-secondary)]">{icon}</span>
        {label}
      </div>
      <Text
        variant="callout"
        as="span"
        className={`mt-1 block truncate font-semibold tabular-nums ${
          accent === true ? 'text-[color:var(--color-accent)]' : 'text-[color:var(--color-label-primary)]'
        }`}
      >
        {value}
      </Text>
    </div>
  );
}
