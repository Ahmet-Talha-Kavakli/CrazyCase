'use client';

import { Coins, Repeat, RotateCcw, Sparkles, Square, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@crazycase/ui/lib/cn';

export type SlotPhase = 'idle' | 'spinning' | 'settled';

interface Props {
  phase: SlotPhase;
  betInput: string;
  onBetChange: (v: string) => void;
  /** Tap → start spin (single). */
  onSpin: () => void;
  /** Begin/extend an auto-spin sequence of N spins. */
  onAutoSpin: (count: number) => void;
  /** Stop any active auto-spin. */
  onAutoSpinStop: () => void;
  /** Manually advance back to idle from `settled`. */
  onReset: () => void;
  /** Wallet balance for the "max" preset & validation hint. */
  balance: bigint;
  /** Provably-fair session ready? Disables Spin until true. */
  sessionReady: boolean;
  /** Truthy when auto-spin loop is currently running. */
  autoSpinActive: boolean;
  /** Spins remaining in the active auto-spin run. */
  autoSpinRemaining: number;
}

const BET_PRESETS = ['/2', '×2', 'max'] as const;
const AUTO_SPIN_COUNTS = [10, 25, 50] as const;

export function BetPanel({
  phase,
  betInput,
  onBetChange,
  onSpin,
  onAutoSpin,
  onAutoSpinStop,
  onReset,
  balance,
  sessionReady,
  autoSpinActive,
  autoSpinRemaining,
}: Props) {
  const spinning = phase === 'spinning';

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
    <div className="grid grid-cols-1 gap-4 border-t border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] p-4 md:grid-cols-[1fr_auto_auto]">
      <BetField
        label="Bahis"
        icon={<Coins className="h-4 w-4" aria-hidden />}
        value={betInput}
        onChange={onBetChange}
        suffix="CC"
        disabled={spinning || autoSpinActive}
        presets={[...BET_PRESETS]}
        onPreset={onBetPreset as (p: string) => void}
      />

      <div className="space-y-2 md:self-stretch">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
          <Repeat className="h-4 w-4" aria-hidden />
          Otomatik spin
        </div>
        <div
          className={cn(
            'grid w-full grid-flow-col auto-cols-fr gap-1 rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-primary)] p-1',
            (spinning && !autoSpinActive) || !sessionReady ? 'opacity-60' : '',
          )}
        >
          {AUTO_SPIN_COUNTS.map((n) => (
            <button
              key={n}
              type="button"
              disabled={!sessionReady || autoSpinActive}
              onClick={() => onAutoSpin(n)}
              className={cn(
                'rounded-[--radius-sm] px-3 py-1.5 text-[13px] font-semibold tabular-nums text-[color:var(--color-label-secondary)] transition',
                'hover:bg-[color:var(--color-fill-tertiary)] hover:text-[color:var(--color-label-primary)]',
                'disabled:cursor-not-allowed disabled:opacity-50',
              )}
              aria-label={`Otomatik ${n} spin`}
            >
              {n}×
            </button>
          ))}
        </div>
        <div className="h-[20px] text-[10px] text-[color:var(--color-label-tertiary)]">
          {autoSpinActive ? `${autoSpinRemaining} spin kaldı` : 'Sıralı tur dizisi'}
        </div>
      </div>

      <div className="flex flex-col justify-end gap-2">
        {autoSpinActive ? (
          <Button
            size="xl"
            fullWidth
            variant="secondary"
            onClick={onAutoSpinStop}
            leftIcon={<Square className="h-4 w-4" aria-hidden />}
          >
            Durdur
          </Button>
        ) : phase === 'settled' ? (
          <div className="grid grid-cols-2 gap-2">
            <Button
              size="xl"
              fullWidth
              variant="ghost"
              onClick={onReset}
              leftIcon={<RotateCcw className="h-4 w-4" aria-hidden />}
            >
              Sıfırla
            </Button>
            <Button
              size="xl"
              fullWidth
              onClick={onSpin}
              disabled={!sessionReady}
              leftIcon={<Sparkles className="h-4 w-4" aria-hidden />}
            >
              Tekrar
            </Button>
          </div>
        ) : (
          <Button
            size="xl"
            fullWidth
            onClick={onSpin}
            disabled={!sessionReady || spinning}
            leftIcon={
              spinning ? (
                <Zap className="h-4 w-4 animate-pulse" aria-hidden />
              ) : (
                <Sparkles className="h-4 w-4" aria-hidden />
              )
            }
          >
            {!sessionReady ? 'Yükleniyor…' : spinning ? 'Çeviriyor…' : 'Spin'}
          </Button>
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

function parsePositiveBigInt(s: string): bigint | null {
  const t = s.trim();
  if (!/^\d+$/.test(t)) return null;
  try {
    return BigInt(t);
  } catch {
    return null;
  }
}
