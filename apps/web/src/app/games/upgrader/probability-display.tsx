'use client';

import { ArrowUpRight, Percent, TrendingUp } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/typography';
import { formatCC } from '@/lib/format';

interface Props {
  /** Success probability [0, 1]. */
  probability: number;
  /** Display multiplier (target / source). */
  multiplier: number;
  /** Source skin price in CC, for delta readout. */
  sourcePriceCC: bigint | null;
  /** Target skin price in CC. */
  targetPriceCC: bigint | null;
}

/**
 * Compact stats panel for the dial — shows probability, multiplier, and the
 * net CC delta on a successful upgrade. Stays mounted across phases so the
 * numbers don't pop in/out.
 */
export function ProbabilityDisplay({
  probability,
  multiplier,
  sourcePriceCC,
  targetPriceCC,
}: Props) {
  const probPct = (probability * 100).toFixed(1);
  const delta =
    sourcePriceCC !== null && targetPriceCC !== null
      ? targetPriceCC - sourcePriceCC
      : null;

  return (
    <Card variant="solid" padding="sm" radius="lg">
      <div className="grid grid-cols-3 gap-2">
        <Stat
          icon={
            <Percent className="h-3 w-3 text-[color:var(--color-system-green)]" aria-hidden />
          }
          label="Şans"
          value={probability > 0 ? `${probPct}%` : '—'}
          accentClass="text-[color:var(--color-system-green)]"
        />
        <Stat
          icon={
            <TrendingUp className="h-3 w-3 text-[color:var(--color-accent)]" aria-hidden />
          }
          label="Çarpan"
          value={multiplier > 0 ? `${multiplier.toFixed(2)}×` : '—'}
        />
        <Stat
          icon={
            <ArrowUpRight
              className="h-3 w-3 text-[color:var(--color-system-yellow)]"
              aria-hidden
            />
          }
          label="Kar"
          value={delta !== null && delta > 0n ? `+${formatCC(delta)}` : '—'}
          accentClass="text-[color:var(--color-system-yellow)]"
        />
      </div>
    </Card>
  );
}

function Stat({
  icon,
  label,
  value,
  accentClass,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  accentClass?: string;
}) {
  return (
    <div className="rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)] px-2 py-1.5">
      <div className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {icon}
        {label}
      </div>
      <Text
        variant="callout"
        as="span"
        className={`mt-0.5 block truncate font-semibold tabular-nums ${
          accentClass ?? 'text-[color:var(--color-label-primary)]'
        }`}
      >
        {value}
      </Text>
    </div>
  );
}
