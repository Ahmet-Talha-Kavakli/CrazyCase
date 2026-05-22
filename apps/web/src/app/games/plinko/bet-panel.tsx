'use client';

import { Coins, RotateCcw, Sparkles, Zap } from 'lucide-react';
import {
  PLINKO_RISK_VALUES,
  PLINKO_ROWS_VALUES,
  type PlinkoRisk,
  type PlinkoRows,
} from '@crazycase/game-plinko';
import { Button } from '@/components/ui/button';
import { cn } from '@crazycase/ui/lib/cn';

export type PlinkoPhase = 'idle' | 'dropping' | 'landed';

interface Props {
  phase: PlinkoPhase;
  betInput: string;
  rows: PlinkoRows;
  risk: PlinkoRisk;
  onBetChange: (v: string) => void;
  onRowsChange: (r: PlinkoRows) => void;
  onRiskChange: (r: PlinkoRisk) => void;
  onDrop: () => void;
  onReset: () => void;
  balance: bigint;
  sessionReady: boolean;
}

const BET_PRESETS = ['/2', '×2', 'max'] as const;
const RISK_LABEL: Record<PlinkoRisk, string> = {
  low: 'Düşük',
  medium: 'Orta',
  high: 'Yüksek',
};

export function BetPanel({
  phase,
  betInput,
  rows,
  risk,
  onBetChange,
  onRowsChange,
  onRiskChange,
  onDrop,
  onReset,
  balance,
  sessionReady,
}: Props) {
  const disabled = phase === 'dropping';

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
    <div className="grid grid-cols-1 gap-4 border-t border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] p-4 md:grid-cols-[1fr_1fr_1fr_auto]">
      <BetField
        label="Bahis"
        icon={<Coins className="h-4 w-4" aria-hidden />}
        value={betInput}
        onChange={onBetChange}
        suffix="CC"
        disabled={disabled}
        presets={[...BET_PRESETS]}
        onPreset={onBetPreset as (p: string) => void}
      />

      <SegmentedField label="Sıra" disabled={disabled}>
        {PLINKO_ROWS_VALUES.map((r) => (
          <Segment
            key={r}
            active={rows === r}
            onClick={() => onRowsChange(r)}
            disabled={disabled}
          >
            {r}
          </Segment>
        ))}
      </SegmentedField>

      <SegmentedField label="Risk" disabled={disabled}>
        {PLINKO_RISK_VALUES.map((r) => (
          <Segment
            key={r}
            active={risk === r}
            onClick={() => onRiskChange(r)}
            disabled={disabled}
            tone={r === 'low' ? 'safe' : r === 'medium' ? 'warn' : 'danger'}
          >
            {RISK_LABEL[r]}
          </Segment>
        ))}
      </SegmentedField>

      <div className="md:self-end">
        {phase !== 'landed' && (
          <Button
            size="xl"
            fullWidth
            onClick={onDrop}
            disabled={!sessionReady || phase === 'dropping'}
            leftIcon={
              phase === 'dropping' ? (
                <Zap className="h-4 w-4 animate-pulse" aria-hidden />
              ) : (
                <Sparkles className="h-4 w-4" aria-hidden />
              )
            }
          >
            {!sessionReady ? 'Yükleniyor…' : phase === 'dropping' ? 'Düşüyor…' : 'Topu düşür'}
          </Button>
        )}
        {phase === 'landed' && (
          <Button
            size="xl"
            fullWidth
            variant="primary"
            onClick={onReset}
            leftIcon={<RotateCcw className="h-4 w-4" aria-hidden />}
          >
            Tekrar oyna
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

function SegmentedField({
  label,
  disabled,
  children,
}: {
  label: string;
  disabled: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {label}
      </div>
      <div
        className={cn(
          'grid w-full grid-flow-col auto-cols-fr gap-1 rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-primary)] p-1',
          disabled && 'opacity-60',
        )}
      >
        {children}
      </div>
      <div className="h-[20px]" />
    </div>
  );
}

function Segment({
  active,
  onClick,
  disabled,
  tone = 'neutral',
  children,
}: {
  active: boolean;
  onClick: () => void;
  disabled: boolean;
  tone?: 'neutral' | 'safe' | 'warn' | 'danger';
  children: React.ReactNode;
}) {
  const activeColor =
    tone === 'safe'
      ? 'var(--color-system-green)'
      : tone === 'warn'
        ? 'var(--color-system-yellow)'
        : tone === 'danger'
          ? 'var(--color-system-red)'
          : 'var(--color-accent)';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'rounded-[--radius-sm] px-2 py-1.5 text-[13px] font-semibold tabular-nums transition',
        'disabled:cursor-not-allowed',
      )}
      style={{
        backgroundColor: active ? `${activeColor}1f` : 'transparent',
        color: active ? activeColor : 'var(--color-label-secondary)',
        boxShadow: active ? `inset 0 0 0 1px ${activeColor}55` : 'none',
      }}
    >
      {children}
    </button>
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
