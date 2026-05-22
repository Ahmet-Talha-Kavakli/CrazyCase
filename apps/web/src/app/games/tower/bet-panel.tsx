'use client';

import { Coins, Layers, RotateCcw, Sparkles, TrendingUp } from 'lucide-react';
import {
  TOWER_DIFFICULTIES,
  TOWER_DIFFICULTY_CONFIG,
  type TowerDifficulty,
} from '@crazycase/game-tower';
import { Button } from '@/components/ui/button';
import { cn } from '@crazycase/ui/lib/cn';
import { formatCC } from '@/lib/format';

export type TowerPhase = 'idle' | 'running' | 'busted' | 'cashed';

interface Props {
  phase: TowerPhase;
  betInput: string;
  difficulty: TowerDifficulty;
  onBetChange: (v: string) => void;
  onDifficultyChange: (d: TowerDifficulty) => void;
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

const DIFFICULTY_META: Record<
  TowerDifficulty,
  { label: string; description: string; accent: string; risk: 1 | 2 | 3 | 4 }
> = {
  easy: {
    label: 'Kolay',
    description: '4 sütun · 1 mayın',
    accent: 'var(--color-system-green)',
    risk: 1,
  },
  medium: {
    label: 'Orta',
    description: '3 sütun · 1 mayın',
    accent: 'var(--color-system-yellow)',
    risk: 2,
  },
  hard: {
    label: 'Zor',
    description: '2 sütun · 1 mayın',
    accent: 'var(--color-system-orange)',
    risk: 3,
  },
  master: {
    label: 'Usta',
    description: '3 sütun · 2 mayın',
    accent: 'var(--color-system-red)',
    risk: 4,
  },
};

export function BetPanel({
  phase,
  betInput,
  difficulty,
  onBetChange,
  onDifficultyChange,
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

  return (
    <div className="grid grid-cols-1 gap-4 border-t border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] p-4 md:grid-cols-[1fr_1.4fr_auto]">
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

      <DifficultyField
        difficulty={difficulty}
        onChange={onDifficultyChange}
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

function DifficultyField({
  difficulty,
  onChange,
  disabled,
}: {
  difficulty: TowerDifficulty;
  onChange: (d: TowerDifficulty) => void;
  disabled: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        <Layers className="h-4 w-4 text-[color:var(--color-label-secondary)]" aria-hidden />
        Zorluk
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {TOWER_DIFFICULTIES.map((d) => {
          const cfg = TOWER_DIFFICULTY_CONFIG[d];
          const meta = DIFFICULTY_META[d];
          const active = difficulty === d;
          return (
            <button
              key={d}
              type="button"
              onClick={() => onChange(d)}
              disabled={disabled}
              aria-pressed={active}
              className={cn(
                'group relative flex flex-col items-center justify-center gap-0.5 rounded-[--radius-md] border px-2 py-2 transition',
                active
                  ? 'bg-[color:var(--color-surface-primary)] shadow-[0_8px_24px_-12px_var(--color-accent)]'
                  : 'border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] hover:border-[color:var(--color-accent)]/60',
                'disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[color:var(--color-separator)]',
              )}
              style={
                active
                  ? {
                      borderColor: meta.accent,
                      boxShadow: `inset 0 0 0 1px ${meta.accent}66, 0 8px 24px -12px ${meta.accent}`,
                    }
                  : undefined
              }
            >
              <span
                className="text-[12px] font-semibold"
                style={{ color: active ? meta.accent : 'var(--color-label-primary)' }}
              >
                {meta.label}
              </span>
              <span className="text-[9px] tabular-nums text-[color:var(--color-label-tertiary)]">
                {cfg.cols}c · {cfg.minesPerRow}m
              </span>
              <RiskMeter level={meta.risk} accent={meta.accent} muted={!active} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

function RiskMeter({
  level,
  accent,
  muted,
}: {
  level: 1 | 2 | 3 | 4;
  accent: string;
  muted: boolean;
}) {
  return (
    <div className="mt-1 flex gap-0.5">
      {[1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className="h-1 w-2 rounded-full"
          style={{
            backgroundColor:
              i <= level
                ? muted
                  ? `${accent}66`
                  : accent
                : 'var(--color-separator)',
          }}
        />
      ))}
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
