'use client';

import { Coins, Crown, Hourglass, Swords } from 'lucide-react';
import { Text } from '@/components/ui/typography';
import { formatCC } from '@/lib/format';

interface Props {
  openCount: number;
  fightingCount: number;
  settledToday: number;
  biggestPayoutCC: bigint;
  hasMyActive: boolean;
}

export function StatsStrip({
  openCount,
  fightingCount,
  settledToday,
  biggestPayoutCC,
  hasMyActive,
}: Props) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      <Stat
        icon={<Hourglass className="h-3.5 w-3.5" aria-hidden />}
        label="Açık"
        value={openCount.toString()}
        accent={openCount > 0}
      />
      <Stat
        icon={<Swords className="h-3.5 w-3.5" aria-hidden />}
        label="Aktif"
        value={fightingCount.toString()}
        pulse={fightingCount > 0}
      />
      <Stat
        icon={<Coins className="h-3.5 w-3.5" aria-hidden />}
        label="Bugün biten"
        value={settledToday.toString()}
      />
      <Stat
        icon={<Crown className="h-3.5 w-3.5" aria-hidden />}
        label="En büyük ödül"
        value={biggestPayoutCC > 0n ? `${formatCC(biggestPayoutCC)} CC` : '—'}
      />
      <Stat label="Benim aktif" value={hasMyActive ? 'Var' : 'Yok'} accent={hasMyActive} />
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  accent,
  pulse,
}: {
  icon?: React.ReactNode;
  label: string;
  value: string;
  accent?: boolean;
  pulse?: boolean;
}) {
  return (
    <div className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] px-3 py-2">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {icon !== undefined && <span className="text-[color:var(--color-label-secondary)]">{icon}</span>}
        {label}
      </div>
      <Text
        variant="callout"
        as="span"
        className={`mt-1 block truncate font-semibold tabular-nums ${
          accent === true
            ? 'text-[color:var(--color-accent)]'
            : 'text-[color:var(--color-label-primary)]'
        } ${pulse === true ? 'animate-pulse' : ''}`}
      >
        {value}
      </Text>
    </div>
  );
}
