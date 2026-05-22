'use client';

import { useState } from 'react';
import { Coins, Sparkles } from 'lucide-react';
import type { CoinflipSide } from '@crazycase/game-coinflip';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Heading, Text } from '@/components/ui/typography';
import { formatCC } from '@/lib/format';
import { sideColor, sideLabel, sideName } from './side-tokens';

interface Props {
  balance: bigint;
  disabled: boolean;
  submitting: boolean;
  onSubmit: (side: CoinflipSide, betCC: bigint) => Promise<void> | void;
}

const PRESETS = ['½', '×2', 'max'] as const;
const QUICK_AMOUNTS = [100n, 500n, 1000n, 5000n, 25_000n];

export function CreateForm({ balance, disabled, submitting, onSubmit }: Props) {
  const [side, setSide] = useState<CoinflipSide>('T');
  const [betInput, setBetInput] = useState('100');
  const [error, setError] = useState<string | null>(null);

  const onPreset = (preset: (typeof PRESETS)[number]) => {
    const current = parsePositiveBigInt(betInput) ?? 0n;
    if (preset === '½') {
      setBetInput((current === 0n ? 100n : current / 2n).toString());
    } else if (preset === '×2') {
      const candidate = current === 0n ? 100n : current * 2n;
      setBetInput((candidate > balance ? balance : candidate).toString());
    } else if (preset === 'max') {
      setBetInput(balance.toString());
    }
  };

  const submit = async () => {
    const bet = parsePositiveBigInt(betInput);
    if (bet === null || bet < 10n) {
      setError('En düşük bahis 10 CC.');
      return;
    }
    if (bet > balance) {
      setError('Yetersiz bakiye.');
      return;
    }
    if (bet > 10_000_000n) {
      setError('En yüksek bahis 10.000.000 CC.');
      return;
    }
    setError(null);
    await onSubmit(side, bet);
  };

  return (
    <Card variant="solid" padding="md" radius="lg" className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <Heading level="headline" as="h3">
          Coinflip oluştur
        </Heading>
        <Text variant="caption" as="span">
          Bakiye {formatCC(balance)} CC
        </Text>
      </div>

      <div>
        <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
          Tarafını seç
        </div>
        <div className="grid grid-cols-2 gap-2">
          <SideButton side="T" active={side === 'T'} onClick={() => setSide('T')} />
          <SideButton side="CT" active={side === 'CT'} onClick={() => setSide('CT')} />
        </div>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
          <span className="flex items-center gap-1">
            <Coins className="h-3 w-3" aria-hidden />
            Bahis
          </span>
          <div className="flex gap-1">
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onPreset(p)}
                disabled={disabled}
                className="rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] px-1.5 py-0.5 text-[9px] font-semibold text-[color:var(--color-label-secondary)] transition hover:bg-[color:var(--color-surface-secondary)] disabled:opacity-40"
              >
                {p}
              </button>
            ))}
          </div>
        </div>
        <div className="flex h-12 items-center rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] px-3 focus-within:border-[color:var(--color-accent)]">
          <input
            value={betInput}
            inputMode="decimal"
            onChange={(e) => setBetInput(e.target.value)}
            disabled={disabled}
            placeholder="100"
            className="w-full bg-transparent text-[15px] font-semibold tabular-nums text-[color:var(--color-label-primary)] focus:outline-none disabled:opacity-50"
            aria-label="Bahis miktarı"
          />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
            CC
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {QUICK_AMOUNTS.map((a) => (
            <button
              key={a.toString()}
              type="button"
              onClick={() => setBetInput(a.toString())}
              disabled={disabled}
              className="rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)] px-2 py-0.5 text-[10px] font-medium tabular-nums text-[color:var(--color-label-secondary)] transition hover:bg-[color:var(--color-surface-secondary)] disabled:opacity-40"
            >
              {formatCC(a)}
            </button>
          ))}
        </div>
      </div>

      <Button
        size="lg"
        fullWidth
        onClick={submit}
        disabled={disabled}
        loading={submitting}
        leftIcon={<Sparkles className="h-4 w-4" aria-hidden />}
      >
        Coinflip oluştur
      </Button>
      {error !== null && (
        <div className="rounded-[--radius-sm] border border-[color:var(--color-system-red)]/40 bg-[color:var(--color-system-red)]/10 px-2 py-1.5 text-center text-[12px] text-[color:var(--color-system-red)]">
          {error}
        </div>
      )}
    </Card>
  );
}

function SideButton({
  side,
  active,
  onClick,
}: {
  side: CoinflipSide;
  active: boolean;
  onClick: () => void;
}) {
  const color = sideColor(side);
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex h-16 flex-col items-center justify-center gap-1 rounded-[--radius-md] border transition"
      style={{
        backgroundColor: active ? `${color}22` : 'var(--color-surface-tertiary)',
        borderColor: active ? color : 'var(--color-separator)',
        boxShadow: active ? `0 0 0 1px ${color} inset` : 'none',
      }}
      aria-pressed={active}
      aria-label={sideName(side)}
    >
      <span
        className="text-[20px] font-extrabold tracking-tight"
        style={{ color: active ? color : 'var(--color-label-primary)' }}
      >
        {sideLabel(side)}
      </span>
      <span className="text-[10px] uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {sideName(side)}
      </span>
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
