'use client';

import { Volume2, VolumeX } from 'lucide-react';
import { PLINKO_RISK_VALUES, PLINKO_ROWS_VALUES, type PlinkoRisk, type PlinkoRows } from '@crazycase/game-plinko';
import { formatUsd, parseUsd } from '@/lib/format';
import { sfxClick } from './plinko-audio';
import { HistoryStrip, type HistoryItem } from './history-strip';

interface Props {
  balance: bigint;
  betInput: string;
  onBetInputChange: (v: string) => void;
  rows: PlinkoRows;
  onRowsChange: (r: PlinkoRows) => void;
  risk: PlinkoRisk;
  onRiskChange: (r: PlinkoRisk) => void;
  dropCount: number;
  onDropCountChange: (n: number) => void;
  totalCost: bigint;
  onDrop: () => void;
  dropDisabled: boolean;
  /** Top havadayken risk + sıra sayısı kilitlenir. */
  configLocked: boolean;
  history: HistoryItem[];
  muted: boolean;
  onMutedToggle: (v: boolean) => void;
}

const DROP_COUNT_OPTIONS: readonly number[] = [1, 5, 10, 25];

const RISK_LABEL: Record<PlinkoRisk, string> = {
  low: 'Düşük', medium: 'Orta', high: 'Yüksek',
};

const QUICK_OPS = [
  { label: '½', op: (v: bigint) => v / 2n },
  { label: '2×', op: (v: bigint) => v * 2n },
];

function parseBI(s: string): bigint | null {
  return parseUsd(s);
}

function centsToInput(cents: bigint): string {
  const dollars = cents / 100n;
  const remainder = cents % 100n;
  return `${dollars}.${remainder.toString().padStart(2, '0')}`;
}

export function BetPanel({
  balance, betInput, onBetInputChange,
  rows, onRowsChange,
  risk, onRiskChange,
  dropCount, onDropCountChange,
  totalCost,
  onDrop, dropDisabled,
  configLocked,
  history,
  muted, onMutedToggle,
}: Props) {
  return (
    <div
      className="relative flex flex-col gap-3 rounded-[14px] border p-4"
      style={{
        background: 'var(--color-surface-primary)',
        borderColor: 'var(--color-border-default)',
      }}
    >
      <div
        className="absolute left-4 right-4 top-0 h-[2px]"
        style={{ background: 'var(--color-accent)' }}
      />

      {/* Mute */}
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={() => onMutedToggle(!muted)}
          className="grid size-[36px] place-items-center rounded-[10px] border transition-colors hover:!border-[color:var(--color-accent)]"
          style={{
            background: 'var(--color-surface-tertiary)',
            borderColor: 'var(--color-border-subtle)',
            color: muted ? 'var(--color-label-tertiary)' : 'var(--color-accent)',
          }}
          aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
        >
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
      </div>

      {/* Stake input */}
      <div className="flex flex-col gap-2">
        <div
          className="flex items-baseline justify-center gap-2 rounded-[10px] border px-4 py-3"
          style={{ background: 'var(--color-surface-tertiary)', borderColor: 'var(--color-border-subtle)' }}
        >
          <span className="text-[12px] font-bold" style={{ color: 'var(--color-label-secondary)' }}>$</span>
          <input
            value={betInput}
            onChange={(e) => onBetInputChange(e.target.value.replace(/[^\d.]/g, ''))}
            inputMode="decimal"
            className="bg-transparent text-center text-[24px] font-bold tracking-tight tabular-nums outline-none"
            style={{ color: 'var(--color-label-primary)', width: `${Math.max(2, betInput.length)}ch` }}
            placeholder="0"
          />
        </div>
        <div className="grid grid-cols-5 gap-1">
          {QUICK_OPS.map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={() => {
                sfxClick();
                const v = parseBI(betInput) ?? 0n;
                onBetInputChange(centsToInput(q.op(v)));
              }}
              className="rounded-[7px] border py-1.5 text-[11px] font-semibold transition-colors hover:!border-[color:var(--color-accent)]"
              style={{ background: 'var(--color-surface-primary)', borderColor: 'var(--color-border-subtle)', color: 'var(--color-label-primary)' }}
            >
              {q.label}
            </button>
          ))}
          {[100, 1000, 10000].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => {
                sfxClick();
                const v = parseBI(betInput) ?? 0n;
                onBetInputChange(centsToInput(v + BigInt(n)));
              }}
              className="rounded-[7px] border py-1.5 text-[11px] font-semibold transition-colors hover:!border-[color:var(--color-accent)]"
              style={{ background: 'var(--color-surface-primary)', borderColor: 'var(--color-border-subtle)', color: 'var(--color-label-primary)' }}
            >
              +${n / 100}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              sfxClick();
              const MAX_BET_CENTS = 100_000n;
              const cap = balance < MAX_BET_CENTS ? balance : MAX_BET_CENTS;
              onBetInputChange(centsToInput(cap));
            }}
            className="rounded-[7px] border py-1.5 text-[11px] font-bold"
            style={{ background: 'var(--color-surface-primary)', borderColor: 'var(--color-border-subtle)', color: 'var(--color-label-primary)' }}
          >
            MAX
          </button>
        </div>
      </div>

      {/* Risk */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[10px] font-bold uppercase" style={{ letterSpacing: '0.10em', color: 'var(--color-label-tertiary)' }}>
          Risk
        </span>
        <div
          className="grid grid-cols-3 gap-[3px] rounded-[10px] border p-[3px]"
          style={{ background: 'var(--color-surface-tertiary)', borderColor: 'var(--color-border-subtle)' }}
        >
          {PLINKO_RISK_VALUES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => { sfxClick(); onRiskChange(r); }}
              disabled={configLocked && risk !== r}
              className="rounded-lg py-2 text-[12px] font-bold uppercase transition-colors disabled:cursor-not-allowed disabled:opacity-40"
              style={{
                letterSpacing: '0.06em',
                background: risk === r ? 'var(--color-accent)' : 'transparent',
                color: risk === r ? 'var(--color-label-inverted)' : 'var(--color-label-secondary)',
              }}
            >
              {RISK_LABEL[r]}
            </button>
          ))}
        </div>
      </div>

      {/* Rows */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[10px] font-bold uppercase" style={{ letterSpacing: '0.10em', color: 'var(--color-label-tertiary)' }}>
          Sıra sayısı
        </span>
        <div
          className="grid grid-cols-3 gap-[3px] rounded-[10px] border p-[3px]"
          style={{ background: 'var(--color-surface-tertiary)', borderColor: 'var(--color-border-subtle)' }}
        >
          {PLINKO_ROWS_VALUES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => { sfxClick(); onRowsChange(r); }}
              disabled={configLocked && rows !== r}
              className="rounded-lg py-2 text-[12px] font-bold uppercase transition-colors tabular-nums disabled:cursor-not-allowed disabled:opacity-40"
              style={{
                background: rows === r ? 'var(--color-accent)' : 'transparent',
                color: rows === r ? 'var(--color-label-inverted)' : 'var(--color-label-secondary)',
              }}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* Drop count */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[10px] font-bold uppercase" style={{ letterSpacing: '0.10em', color: 'var(--color-label-tertiary)' }}>
          Top sayısı
        </span>
        <div
          className="grid grid-cols-4 gap-[3px] rounded-[10px] border p-[3px]"
          style={{ background: 'var(--color-surface-tertiary)', borderColor: 'var(--color-border-subtle)' }}
        >
          {DROP_COUNT_OPTIONS.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => { sfxClick(); onDropCountChange(n); }}
              className="rounded-lg py-2 text-[12px] font-bold uppercase transition-colors tabular-nums"
              style={{
                background: dropCount === n ? 'var(--color-accent)' : 'transparent',
                color: dropCount === n ? 'var(--color-label-inverted)' : 'var(--color-label-secondary)',
              }}
            >
              {n}×
            </button>
          ))}
        </div>
      </div>

      {/* Drop */}
      <button
        type="button"
        onClick={() => { if (!dropDisabled) { sfxClick(); onDrop(); } }}
        disabled={dropDisabled}
        className="flex flex-col items-center justify-center gap-0.5 rounded-[14px] py-3 transition-transform active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50"
        style={{
          background: 'linear-gradient(135deg, #22a06b 0%, #16a34a 50%, #15803d 100%)',
          color: '#fff',
          boxShadow: '0 6px 18px rgba(22,163,74,0.35), 0 0 0 1px rgba(22,163,74,0.40) inset',
        }}
      >
        <span className="text-[15px] font-extrabold uppercase" style={{ letterSpacing: '0.10em' }}>
          {dropCount > 1 ? `${dropCount} Top Bırak` : 'Topu Bırak'}
        </span>
        {dropCount > 1 && (
          <span className="text-[10px] font-semibold tabular-nums" style={{ color: 'rgba(255,255,255,0.85)' }}>
            Toplam: {formatUsd(totalCost)}
          </span>
        )}
      </button>

      {/* History */}
      <div className="flex flex-col gap-1.5 pt-1">
        <span className="text-[10px] font-bold uppercase" style={{ letterSpacing: '0.10em', color: 'var(--color-label-tertiary)' }}>
          Son drop'lar
        </span>
        <HistoryStrip items={history} />
      </div>
    </div>
  );
}
