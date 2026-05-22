'use client';

import { Coins, Flame, Hand, Sparkles, Target } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@crazycase/ui/lib/cn';
import { formatCC } from '@/lib/format';
import type { Phase } from '@/lib/lava-room';

interface Props {
  phase: Phase;
  countdownMs: number;
  betInput: string;
  autoCashoutInput: string;
  onBetChange: (v: string) => void;
  onAutoCashoutChange: (v: string) => void;
  onBet: () => void;
  onCashout: () => void;
  balance: bigint;
  myActiveBetCC: bigint;
  liveMultiplier: number;
  myAlreadyBet: boolean;
  myCashedOut: boolean;
  sessionReady: boolean;
}

const BET_PRESETS = ['/2', '×2', 'max'] as const;
const CASHOUT_PRESETS = ['1.5', '2', '5', '10'] as const;

export function BetBar({
  phase,
  countdownMs,
  betInput,
  autoCashoutInput,
  onBetChange,
  onAutoCashoutChange,
  onBet,
  onCashout,
  balance,
  myActiveBetCC,
  liveMultiplier,
  myAlreadyBet,
  myCashedOut,
  sessionReady,
}: Props) {
  const inputsLocked = phase !== 'betting' || myAlreadyBet;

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
    <div className="grid grid-cols-1 gap-3 border-t border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] p-3 md:grid-cols-[1.1fr_1fr_auto] md:items-end">
      <Field
        icon={<Coins className="h-4 w-4" aria-hidden />}
        label="Bahis"
        value={betInput}
        onChange={onBetChange}
        suffix="CC"
        disabled={inputsLocked}
        presets={[...BET_PRESETS]}
        onPreset={onBetPreset as (p: string) => void}
      />
      <Field
        icon={<Target className="h-4 w-4" aria-hidden />}
        label="Otomatik bırakma"
        value={autoCashoutInput}
        onChange={onAutoCashoutChange}
        suffix="×"
        disabled={inputsLocked}
        presets={[...CASHOUT_PRESETS]}
        onPreset={onAutoCashoutChange}
      />
      <PrimaryAction
        phase={phase}
        countdownMs={countdownMs}
        liveMultiplier={liveMultiplier}
        myActiveBetCC={myActiveBetCC}
        myAlreadyBet={myAlreadyBet}
        myCashedOut={myCashedOut}
        sessionReady={sessionReady}
        onBet={onBet}
        onCashout={onCashout}
      />
    </div>
  );
}

function PrimaryAction({
  phase,
  countdownMs,
  liveMultiplier,
  myActiveBetCC,
  myAlreadyBet,
  myCashedOut,
  sessionReady,
  onBet,
  onCashout,
}: Pick<
  Props,
  'phase' | 'countdownMs' | 'liveMultiplier' | 'myActiveBetCC' | 'myAlreadyBet' | 'myCashedOut' | 'sessionReady' | 'onBet' | 'onCashout'
>) {
  if (phase === 'betting') {
    const seconds = Math.max(0, Math.ceil(countdownMs / 1000));
    if (myAlreadyBet) {
      return (
        <Button size="xl" variant="secondary" disabled fullWidth>
          Patatesi tuttun · {seconds}s
        </Button>
      );
    }
    return (
      <Button
        size="xl"
        fullWidth
        onClick={onBet}
        disabled={!sessionReady}
        leftIcon={<Sparkles className="h-4 w-4" aria-hidden />}
      >
        Patatesi kap · {seconds}s
      </Button>
    );
  }

  if (phase === 'running') {
    if (myCashedOut) {
      return (
        <Button size="xl" variant="secondary" disabled fullWidth>
          Bıraktın
        </Button>
      );
    }
    if (myAlreadyBet) {
      const projection = (myActiveBetCC * BigInt(Math.round(liveMultiplier * 100))) / 100n;
      return (
        <Button
          size="xl"
          fullWidth
          variant="danger"
          onClick={onCashout}
          leftIcon={<Hand className="h-4 w-4" aria-hidden />}
        >
          <span className="flex items-baseline gap-2">
            Bırak
            <span className="text-[14px] font-normal opacity-90">{formatCC(projection)} CC</span>
          </span>
        </Button>
      );
    }
    return (
      <Button size="xl" variant="secondary" disabled fullWidth leftIcon={<Flame className="h-4 w-4" aria-hidden />}>
        Patates ısınıyor · sonrakini bekle
      </Button>
    );
  }

  return (
    <Button size="xl" variant="secondary" disabled fullWidth>
      Patladı · sonraki round
    </Button>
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
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        <span className="text-[color:var(--color-label-secondary)]">{icon}</span>
        {label}
      </div>
      <div className="flex items-center gap-2 rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-primary)] px-3 py-2">
        <input
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="min-w-0 flex-1 bg-transparent text-[16px] font-semibold tabular-nums outline-none disabled:opacity-50"
        />
        <span className="text-[11px] text-[color:var(--color-label-tertiary)]">{suffix}</span>
      </div>
      <div className="flex gap-1">
        {presets.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPreset(p)}
            disabled={disabled}
            className={cn(
              'rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] px-2 py-0.5 text-[10px] font-medium tabular-nums text-[color:var(--color-label-secondary)] transition',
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
