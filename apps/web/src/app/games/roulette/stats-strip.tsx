'use client';

import { Activity, Hourglass, Sparkles, Users } from 'lucide-react';
import type { RouletteColor } from '@crazycase/game-roulette';
import { Text } from '@/components/ui/typography';
import { formatCC } from '@/lib/format';

interface Props {
  roundId: number;
  activePlayers: number;
  totalPotCC: bigint;
  lastColor: RouletteColor | null;
  lastSlot: number | null;
}

const COLOR_LABEL: Record<RouletteColor, string> = {
  red: 'Kırmızı',
  black: 'Siyah',
  green: 'Yeşil',
};

const COLOR_HEX: Record<RouletteColor, string> = {
  red: 'var(--color-system-red)',
  black: 'var(--color-label-primary)',
  green: 'var(--color-system-green)',
};

export function StatsStrip({ roundId, activePlayers, totalPotCC, lastColor, lastSlot }: Props) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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
        icon={<Sparkles className="h-3.5 w-3.5" aria-hidden />}
        label="Son sonuç"
        value={lastColor !== null && lastSlot !== null ? `${COLOR_LABEL[lastColor]} · ${lastSlot}` : '—'}
        valueStyle={lastColor !== null ? { color: COLOR_HEX[lastColor] } : undefined}
      />
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  accent,
  valueStyle,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  accent?: boolean;
  valueStyle?: React.CSSProperties;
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
        style={valueStyle}
      >
        {value}
      </Text>
    </div>
  );
}
