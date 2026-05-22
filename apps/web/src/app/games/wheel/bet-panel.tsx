'use client';

import { Coins, Sparkles } from 'lucide-react';
import type { WheelColor } from '@crazycase/game-wheel';
import { Avatar } from '@/components/ui/avatar';
import { Text } from '@/components/ui/typography';
import { cn } from '@crazycase/ui/lib/cn';
import { formatCC } from '@/lib/format';
import type { Phase } from '@/lib/wheel-room';

export interface MyBets {
  yellow: bigint;
  red: bigint;
  blue: bigint;
  gold: bigint;
}

export interface BettorPreview {
  playerId: string;
  username: string;
  amountCC: bigint;
}

interface Props {
  phase: Phase;
  countdownMs: number;
  betInput: string;
  onBetChange: (v: string) => void;
  onBet: (color: WheelColor) => void;
  balance: bigint;
  myBets: MyBets;
  previewByColor: Record<WheelColor, BettorPreview[]>;
  totalByColor: Record<WheelColor, bigint>;
  sessionReady: boolean;
}

const PRESETS = ['/2', '×2', 'max'] as const;
export const COLOR_ORDER: readonly WheelColor[] = ['yellow', 'red', 'blue', 'gold'] as const;

const COLOR_LABEL: Record<WheelColor, string> = {
  yellow: 'Sarı',
  red: 'Kırmızı',
  blue: 'Mavi',
  gold: 'Altın',
};

const COLOR_MULT: Record<WheelColor, string> = {
  yellow: '2×',
  red: '5×',
  blue: '10×',
  gold: '50×',
};

const COLOR_ODDS: Record<WheelColor, string> = {
  yellow: '60%',
  red: '26.7%',
  blue: '10%',
  gold: '3.3%',
};

export function BetPanel({
  phase,
  countdownMs,
  betInput,
  onBetChange,
  onBet,
  balance,
  myBets,
  previewByColor,
  totalByColor,
  sessionReady,
}: Props) {
  const locked = phase !== 'betting' || !sessionReady;

  const onPreset = (preset: (typeof PRESETS)[number]) => {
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

  const seconds = Math.max(0, Math.ceil(countdownMs / 1000));

  return (
    <div className="border-t border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] p-3">
      {/* Amount field + presets */}
      <div className="mb-3 grid grid-cols-1 gap-2 md:grid-cols-[1fr_auto] md:items-end">
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
            <Coins className="h-3.5 w-3.5 text-[color:var(--color-label-secondary)]" aria-hidden />
            Bahis miktarı
            {phase !== 'betting' && (
              <span className="ml-auto rounded-[--radius-sm] bg-[color:var(--color-surface-elevated)] px-2 py-0.5 text-[color:var(--color-label-secondary)]">
                Bahis penceresi kapalı
              </span>
            )}
            {phase === 'betting' && (
              <span className="ml-auto rounded-[--radius-sm] bg-[color:var(--color-accent)]/15 px-2 py-0.5 tabular-nums text-[color:var(--color-accent)]">
                {seconds}s kaldı
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-primary)] px-3 py-2">
            <input
              type="text"
              inputMode="decimal"
              value={betInput}
              onChange={(e) => onBetChange(e.target.value)}
              disabled={locked}
              className="min-w-0 flex-1 bg-transparent text-[16px] font-semibold tabular-nums outline-none disabled:opacity-50"
              aria-label="Bahis miktarı"
            />
            <span className="text-[11px] text-[color:var(--color-label-tertiary)]">CC</span>
          </div>
          <div className="flex gap-1">
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onPreset(p)}
                disabled={locked}
                className={cn(
                  'rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] px-2 py-0.5 text-[10px] font-medium tabular-nums text-[color:var(--color-label-secondary)] transition',
                  'hover:border-[color:var(--color-accent)] hover:text-[color:var(--color-label-primary)] disabled:opacity-40',
                )}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
        <div className="text-right md:self-end">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
            Bakiye
          </div>
          <div className="text-[15px] font-semibold tabular-nums text-[color:var(--color-label-primary)]">
            {formatCC(balance)} CC
          </div>
        </div>
      </div>

      {/* Four colour bet boxes */}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {COLOR_ORDER.map((c) => (
          <BetBox
            key={c}
            color={c}
            label={COLOR_LABEL[c]}
            multiplier={COLOR_MULT[c]}
            odds={COLOR_ODDS[c]}
            locked={locked}
            onClick={() => onBet(c)}
            myStake={myBets[c]}
            totalStake={totalByColor[c]}
            previews={previewByColor[c]}
          />
        ))}
      </div>
    </div>
  );
}

function BetBox({
  color,
  label,
  multiplier,
  odds,
  locked,
  onClick,
  myStake,
  totalStake,
  previews,
}: {
  color: WheelColor;
  label: string;
  multiplier: string;
  odds: string;
  locked: boolean;
  onClick: () => void;
  myStake: bigint;
  totalStake: bigint;
  previews: BettorPreview[];
}) {
  const palette = BOX_PALETTE[color];
  const myActive = myStake > 0n;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={locked}
      className={cn(
        'group relative flex flex-col gap-2 overflow-hidden rounded-[--radius-lg] border p-3 text-left transition-all duration-200',
        'disabled:cursor-not-allowed disabled:opacity-60',
        !locked && 'hover:scale-[1.015] hover:shadow-[0_18px_40px_-22px_rgba(0,0,0,0.5)]',
      )}
      style={{
        background: palette.bg,
        borderColor: myActive ? palette.activeBorder : palette.border,
        boxShadow: myActive ? `0 0 0 1px ${palette.activeBorder} inset` : undefined,
      }}
    >
      <div className="flex items-center justify-between">
        <span className="rounded-full bg-black/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white/95 backdrop-blur">
          {label}
        </span>
        <span className="text-[18px] font-extrabold tabular-nums text-white">{multiplier}</span>
      </div>

      <div className="flex items-end justify-between gap-2">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-white/65">
            Toplam pot
          </div>
          <div className="text-[16px] font-bold tabular-nums text-white">
            {formatCC(totalStake)} CC
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-white/65">
            Senin
          </div>
          <div
            className={cn(
              'text-[13px] font-semibold tabular-nums',
              myActive ? 'text-white' : 'text-white/55',
            )}
          >
            {myActive ? `${formatCC(myStake)}` : '—'}
          </div>
        </div>
      </div>

      <div className="flex min-h-[24px] items-center gap-1.5">
        {previews.length === 0 ? (
          <Text variant="caption" as="span" className="text-white/55">
            ~{odds}
          </Text>
        ) : (
          <>
            <div className="flex -space-x-2">
              {previews.slice(0, 4).map((p) => (
                <Avatar
                  key={p.playerId}
                  seed={p.playerId}
                  name={p.username}
                  size={20}
                  className="ring-2 ring-black/40"
                />
              ))}
            </div>
            {previews.length > 4 && (
              <span className="text-[11px] font-semibold tabular-nums text-white/80">
                +{previews.length - 4}
              </span>
            )}
          </>
        )}
        {!locked && (
          <span className="ml-auto inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-white/80">
            <Sparkles className="h-3 w-3" aria-hidden />
            Koy
          </span>
        )}
      </div>
    </button>
  );
}

const BOX_PALETTE: Record<
  WheelColor,
  { bg: string; border: string; activeBorder: string }
> = {
  yellow: {
    bg: 'linear-gradient(135deg, #ffd64a 0%, #c98700 100%)',
    border: 'rgba(255,255,255,0.1)',
    activeBorder: 'rgba(255,255,255,0.75)',
  },
  red: {
    bg: 'linear-gradient(135deg, #ff5b53 0%, #c91e16 100%)',
    border: 'rgba(255,255,255,0.1)',
    activeBorder: 'rgba(255,255,255,0.65)',
  },
  blue: {
    bg: 'linear-gradient(135deg, #4aa6ff 0%, #0a4faa 100%)',
    border: 'rgba(255,255,255,0.1)',
    activeBorder: 'rgba(255,255,255,0.7)',
  },
  gold: {
    bg: 'linear-gradient(135deg, #ffe27a 0%, #a86a09 100%)',
    border: 'rgba(255, 220, 100, 0.35)',
    activeBorder: 'rgba(255,255,255,0.85)',
  },
};

function parsePositiveBigInt(s: string): bigint | null {
  const t = s.trim();
  if (!/^\d+$/.test(t)) return null;
  try {
    return BigInt(t);
  } catch {
    return null;
  }
}
