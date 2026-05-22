'use client';

import { useEffect, useRef } from 'react';
import { Coins, Dice5, Repeat, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@crazycase/ui/lib/cn';

export type DicePhase = 'idle' | 'rolling' | 'settled';

interface Props {
  phase: DicePhase;
  betInput: string;
  onBetChange: (v: string) => void;
  onRoll: () => void;
  balance: bigint;
  sessionReady: boolean;
  autoRollEnabled: boolean;
  autoRollRemaining: number;
  autoRollCount: number;
  onAutoRollCountChange: (n: number) => void;
  onAutoRollToggle: () => void;
}

const BET_PRESETS = ['/2', '×2', 'max'] as const;
const AUTO_PRESETS = [10, 25, 50, 100] as const;

export function BetPanel({
  phase,
  betInput,
  onBetChange,
  onRoll,
  balance,
  sessionReady,
  autoRollEnabled,
  autoRollRemaining,
  autoRollCount,
  onAutoRollCountChange,
  onAutoRollToggle,
}: Props) {
  const disabledInputs = phase === 'rolling' || autoRollEnabled;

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
      <BetField
        label="Bahis"
        icon={<Coins className="h-4 w-4" aria-hidden />}
        value={betInput}
        onChange={onBetChange}
        suffix="CC"
        disabled={disabledInputs}
        presets={[...BET_PRESETS]}
        onPreset={onBetPreset as (p: string) => void}
      />

      <AutoRollField
        count={autoRollCount}
        enabled={autoRollEnabled}
        remaining={autoRollRemaining}
        onCountChange={onAutoRollCountChange}
        disabled={phase === 'rolling'}
      />

      <div className="flex flex-col gap-2 md:self-end">
        {autoRollEnabled ? (
          <Button
            size="xl"
            fullWidth
            variant="danger"
            onClick={onAutoRollToggle}
            leftIcon={<Square className="h-4 w-4" aria-hidden />}
          >
            Auto durdur · {autoRollRemaining}
          </Button>
        ) : (
          <>
            <Button
              size="xl"
              fullWidth
              onClick={onRoll}
              disabled={!sessionReady || phase === 'rolling'}
              leftIcon={<Dice5 className="h-4 w-4" aria-hidden />}
            >
              {sessionReady ? (phase === 'rolling' ? 'Zar dönüyor…' : 'Zarı at') : 'Yükleniyor…'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              fullWidth
              onClick={onAutoRollToggle}
              disabled={!sessionReady || phase === 'rolling' || autoRollCount < 1}
              leftIcon={<Repeat className="h-4 w-4" aria-hidden />}
            >
              Auto başlat ({autoRollCount})
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function BetField({
  label,
  icon,
  value,
  onChange,
  suffix,
  disabled,
  presets,
  onPreset,
}: {
  label: string;
  icon: React.ReactNode;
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
          inputMode="numeric"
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

function AutoRollField({
  count,
  enabled,
  remaining,
  onCountChange,
  disabled,
}: {
  count: number;
  enabled: boolean;
  remaining: number;
  onCountChange: (n: number) => void;
  disabled: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  // Sync external changes (e.g. preset clicks) into the input without fighting user typing.
  useEffect(() => {
    if (inputRef.current === null) return;
    if (document.activeElement === inputRef.current) return;
    inputRef.current.value = count.toString();
  }, [count]);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        <Repeat className="h-4 w-4 text-[color:var(--color-label-secondary)]" aria-hidden />
        Auto sayısı
        {enabled && (
          <span className="ml-auto rounded-[--radius-sm] bg-[color:var(--color-system-orange)]/20 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[color:var(--color-system-orange)]">
            {remaining} kaldı
          </span>
        )}
      </div>
      <div className="flex items-center gap-2 rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-primary)] px-3 py-2.5">
        <input
          ref={inputRef}
          type="number"
          min={1}
          max={500}
          defaultValue={count}
          onChange={(e) => {
            const v = parseInt(e.target.value, 10);
            if (Number.isFinite(v)) onCountChange(Math.max(1, Math.min(500, v)));
          }}
          disabled={disabled || enabled}
          className="min-w-0 flex-1 bg-transparent text-[17px] font-semibold tabular-nums outline-none disabled:opacity-50 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <span className="text-[12px] text-[color:var(--color-label-tertiary)]">round</span>
      </div>
      <div className="flex gap-1">
        {AUTO_PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onCountChange(p)}
            disabled={disabled || enabled}
            className={cn(
              'rounded-[--radius-sm] border bg-[color:var(--color-surface-tertiary)] px-2.5 py-1 text-[11px] font-medium tabular-nums transition',
              count === p
                ? 'border-[color:var(--color-accent)] text-[color:var(--color-label-primary)]'
                : 'border-[color:var(--color-separator)] text-[color:var(--color-label-secondary)] hover:border-[color:var(--color-accent)] hover:text-[color:var(--color-label-primary)]',
              'disabled:opacity-40 disabled:hover:border-[color:var(--color-separator)] disabled:hover:text-[color:var(--color-label-secondary)]',
            )}
          >
            {p}
          </button>
        ))}
      </div>
    </div>
  );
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
