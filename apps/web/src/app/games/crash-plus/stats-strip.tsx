'use client';

import { Activity, Hourglass, TrendingUp, Users, Zap } from 'lucide-react';
import { Text } from '@/components/ui/typography';
import { formatCC } from '@/lib/format';

interface Props {
  roundId: number;
  activePlayers: number;
  totalPotCC: bigint;
  lastCrash: number | null;
  highestRecent: number;
  /** Rush rate over the visible history window (0..1). */
  rushedRateToday: number;
  /** Absolute count of Rush rounds in the visible history window. */
  rushedCountToday: number;
}

export function StatsStrip({
  roundId,
  activePlayers,
  totalPotCC,
  lastCrash,
  highestRecent,
  rushedRateToday,
  rushedCountToday,
}: Props) {
  const ratePct = (rushedRateToday * 100).toFixed(1);
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
      <Stat icon={<Hourglass className="h-3.5 w-3.5" aria-hidden />} label="Round" value={`#${roundId}`} />
      <Stat
        icon={<Users className="h-3.5 w-3.5" aria-hidden />}
        label="Oyuncu"
        value={activePlayers.toString()}
        accent={activePlayers > 0}
      />
      <Stat
        icon={<Activity className="h-3.5 w-3.5" aria-hidden />}
        label="Toplam pot"
        value={`${formatCC(totalPotCC)} CC`}
      />
      <Stat
        icon={<TrendingUp className="h-3.5 w-3.5" aria-hidden />}
        label="Son / Zirve"
        value={lastCrash !== null ? `${lastCrash.toFixed(2)}× / ${highestRecent.toFixed(2)}×` : '—'}
      />
      <Stat
        icon={<Zap className="h-3.5 w-3.5 text-[color:var(--color-system-red)]" aria-hidden />}
        label="Rush bugün"
        value={rushedCountToday > 0 ? `${rushedCountToday} · ${ratePct}%` : '—'}
        danger={rushedCountToday > 0}
      />
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  accent,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  accent?: boolean;
  danger?: boolean;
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
          danger === true
            ? 'text-[color:var(--color-system-red)]'
            : accent === true
              ? 'text-[color:var(--color-system-orange)]'
              : 'text-[color:var(--color-label-primary)]'
        }`}
      >
        {value}
      </Text>
    </div>
  );
}
