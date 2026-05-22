'use client';

import { Coins, Sparkles, Target, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@crazycase/ui/lib/cn';
import { formatCC } from '@/lib/format';

interface Props {
  phase: 'idle' | 'running' | 'crashed';
  betInput: string;
  autoCashoutInput: string;
  onBetChange: (v: string) => void;
  onAutoCashoutChange: (v: string) => void;
  onStart: () => void;
  onCashout: () => void;
  liveMultiplier: number;
  activeBetCC: bigint;
  balance: bigint;
  sessionReady: boolean;
}

const BET_PRESETS = ['/2', '×2', 'max'] as const;
const CASHOUT_PRESETS = ['1.5', '2', '5', '10'] as const;

export function BetPanel({
  phase,
  betInput,
  autoCashoutInput,
  onBetChange,
  onAutoCashoutChange,
  onStart,
  onCashout,
  liveMultiplier,
  activeBetCC,
  balance,
  sessionReady,
}: Props) {
  const disabled = phase !== 'idle';

  const onBetPreset = (preset: (typeof BET_PRESETS)[number]) => {
    const current = parsePositiveBigInt(betInput) ?? 0n;
    if (preset === '/2') {
      onBetChange((current === 0n ? 100n : current / 2n).toString());
    } else if (preset === '×2') {
      const candidate = current === 0n ? 100n : current * 2n;
      onBetChange((candidate > balance ? balance : candidate).toString());
    } else if (preset === 'max') {
      onBetChange(balance.toString());
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 border-t border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] p-4 md:grid-cols-[1fr_1fr_auto]">
      <Field
        icon={<Coins className="h-4 w-4" aria-hidden />}
        label="Bahis"
        value={betInput}
        onChange={onBetChange}
        suffix="CC"
        disabled={disabled}
        presets={[...BET_PRESETS]}
        onPreset={onBetPreset as (p: string) => void}
      />
      <Field
        icon={<Target className="h-4 w-4" aria-hidden />}
        label="Otomatik çekiş"
        value={autoCashoutInput}
        onChange={onAutoCashoutChange}
        suffix="×"
        disabled={disabled}
        presets={[...CASHOUT_PRESETS]}
        onPreset={onAutoCashoutChange}
      />

      <div className="md:self-end">
        {phase === 'idle' && (
          <Button
            size="xl"
            fullWidth
            onClick={onStart}
            disabled={!sessionReady}
            leftIcon={<Sparkles className="h-4 w-4" aria-hidden />}
          >
            {sessionReady ? 'Bahsi yerleştir' : 'Yükleniyor…'}
          </Button>
        )}
        {phase === 'running' && (
          <Button
            size="xl"
            fullWidth
            variant="danger"
            onClick={onCashout}
            leftIcon={<TrendingUp className="h-4 w-4" aria-hidden />}
          >
            <span className="flex items-baseline gap-2">
              Çekil
              <span className="text-[15px] font-normal opacity-90">
                {formatCC(estimatePayout(activeBetCC, liveMultiplier))} CC
              </span>
            </span>
          </Button>
        )}
        {phase === 'crashed' && (
          <Button size="xl" fullWidth variant="secondary" disabled>
            Sonraki round hazırlanıyor…
          </Button>
        )}
      </div>
    </div>
  );
}

function Field({
  icon,
  label,
  value,
  onChange,
  suffix,
  disabled,
  presets,
  onPreset,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  onChange: (v: string) => void;
  suffix: string;
  disabled: boolean;
  presets: string[];
  onPreset: (p: string) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        <span className="text-[color:var(--color-label-secondary)]">{icon}</span>
        {label}
      </div>
      <div className="flex items-center gap-2 rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-primary)] px-3 py-2.5">
        <input
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="min-w-0 flex-1 bg-transparent text-[17px] font-semibold tabular-nums outline-none disabled:opacity-50"
        />
        <span className="text-[12px] text-[color:var(--color-label-tertiary)]">{suffix}</span>
      </div>
      <div className="flex gap-1">
        {presets.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPreset(p)}
            disabled={disabled}
            className={cn(
              'rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] px-2.5 py-1 text-[11px] font-medium tabular-nums text-[color:var(--color-label-secondary)] transition',
              'hover:border-[color:var(--color-accent)] hover:text-[color:var(--color-label-primary)] disabled:opacity-40 disabled:hover:border-[color:var(--color-separator)] disabled:hover:text-[color:var(--color-label-secondary)]',
            )}
          >
            {p}
          </button>
        ))}
      </div>
    </div>
  );
}

function estimatePayout(bet: bigint, multiplier: number): bigint {
  if (bet === 0n) return 0n;
  return (bet * BigInt(Math.round(multiplier * 100))) / 100n;
}

function parsePositiveBigInt(s: string): bigint | null {
  const t = s.trim();
  if (!/^\d+$/.test(t)) return null;
  try {
    return BigInt(t);
  } catch {
    return null;
  }
}
