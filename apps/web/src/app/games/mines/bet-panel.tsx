'use client';

import { Bomb, Coins, RotateCcw, Sparkles, TrendingUp } from 'lucide-react';
import { MINES_MAX_MINES, MINES_MIN_MINES } from '@crazycase/game-mines';
import { Button } from '@/components/ui/button';
import { cn } from '@crazycase/ui/lib/cn';
import { formatCC } from '@/lib/format';

export type MinesPhase = 'idle' | 'running' | 'busted' | 'cashed';

interface Props {
  phase: MinesPhase;
  betInput: string;
  mineCount: number;
  onBetChange: (v: string) => void;
  onMineCountChange: (n: number) => void;
  onStart: () => void;
  onCashout: () => void;
  onReset: () => void;
  balance: bigint;
  potentialPayoutCC: bigint;
  currentMultiplier: number;
  canCashout: boolean;
  sessionReady: boolean;
}

const BET_PRESETS = ['/2', '×2', 'max'] as const;
const MINE_PRESETS = [1, 3, 5, 10, 24] as const;

export function BetPanel({
  phase,
  betInput,
  mineCount,
  onBetChange,
  onMineCountChange,
  onStart,
  onCashout,
  onReset,
  balance,
  potentialPayoutCC,
  currentMultiplier,
  canCashout,
  sessionReady,
}: Props) {
  const disabledInputs = phase === 'running';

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

  const clampMines = (n: number) => Math.max(MINES_MIN_MINES, Math.min(MINES_MAX_MINES, n));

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

      <MineField
        mineCount={mineCount}
        onChange={(n) => onMineCountChange(clampMines(n))}
        onPreset={(p) => onMineCountChange(clampMines(p))}
        disabled={disabledInputs}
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
            disabled={!canCashout}
            leftIcon={<TrendingUp className="h-4 w-4" aria-hidden />}
          >
            <span className="flex items-baseline gap-2 truncate">
              <span>Çekil</span>
              <span className="text-[15px] font-normal opacity-90 tabular-nums">
                {canCashout
                  ? `${formatCC(potentialPayoutCC)} CC · ${currentMultiplier.toFixed(2)}×`
                  : 'Bir kare aç'}
              </span>
            </span>
          </Button>
        )}
        {(phase === 'busted' || phase === 'cashed') && (
          <Button
            size="xl"
            fullWidth
            variant={phase === 'cashed' ? 'primary' : 'secondary'}
            onClick={onReset}
            leftIcon={<RotateCcw className="h-4 w-4" aria-hidden />}
          >
            Yeni round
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

function MineField({
  mineCount,
  onChange,
  onPreset,
  disabled,
}: {
  mineCount: number;
  onChange: (n: number) => void;
  onPreset: (p: number) => void;
  disabled: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        <Bomb className="h-4 w-4 text-[color:var(--color-label-secondary)]" aria-hidden />
        Mayın sayısı
      </div>
      <div className="flex items-center gap-2 rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-primary)] px-3 py-2.5">
        <button
          type="button"
          onClick={() => onChange(mineCount - 1)}
          disabled={disabled || mineCount <= MINES_MIN_MINES}
          aria-label="Azalt"
          className="grid h-6 w-6 place-items-center rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)] text-[14px] font-semibold text-[color:var(--color-label-secondary)] transition hover:bg-[color:var(--color-surface-secondary)] hover:text-[color:var(--color-label-primary)] disabled:opacity-40 disabled:hover:bg-[color:var(--color-surface-tertiary)]"
        >
          −
        </button>
        <input
          type="number"
          min={MINES_MIN_MINES}
          max={MINES_MAX_MINES}
          value={mineCount}
          onChange={(e) => {
            const v = parseInt(e.target.value, 10);
            if (Number.isFinite(v)) onChange(v);
          }}
          disabled={disabled}
          className="min-w-0 flex-1 bg-transparent text-center text-[17px] font-semibold tabular-nums outline-none disabled:opacity-50 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <button
          type="button"
          onClick={() => onChange(mineCount + 1)}
          disabled={disabled || mineCount >= MINES_MAX_MINES}
          aria-label="Arttır"
          className="grid h-6 w-6 place-items-center rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)] text-[14px] font-semibold text-[color:var(--color-label-secondary)] transition hover:bg-[color:var(--color-surface-secondary)] hover:text-[color:var(--color-label-primary)] disabled:opacity-40 disabled:hover:bg-[color:var(--color-surface-tertiary)]"
        >
          +
        </button>
      </div>
      <div className="flex gap-1">
        {MINE_PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPreset(p)}
            disabled={disabled}
            className={cn(
              'rounded-[--radius-sm] border bg-[color:var(--color-surface-tertiary)] px-2.5 py-1 text-[11px] font-medium tabular-nums transition',
              mineCount === p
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
