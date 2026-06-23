'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@crazycase/ui/lib/cn';
import { PAYOUT_MULTIPLIER, type RouletteColor } from '@crazycase/game-roulette';
import { formatUsd } from '@/lib/format';
import { sfxClick } from '@/lib/roulette-audio';
import { ColorIcon } from './color-icons';
import type { WheelPhase } from './roulette-wheel';
import type { LiveBettor, LiveBettorBet } from './live-bettors';

export type BetMode = 'cc' | 'skin';

/** Tek bir renge ait kullanıcı bahis state'i — sade. */
export interface ColorSlot {
  color: RouletteColor;
  activeBetCC: bigint;
  pendingBet: boolean;
  payoutCC: bigint;
  won: boolean;
}

interface Props {
  phase: WheelPhase;
  winningColor: RouletteColor | null;
  balance: bigint;
  mode: BetMode;
  onModeChange: (mode: BetMode) => void;
  /** Tek input — tüm renklere uygulanır. */
  betInput: string;
  onBetInputChange: (v: string) => void;
  /** Skin selection summary. */
  selectedSkinCount: number;
  selectedSkinValueCC: bigint;
  onClearSkinSelection: () => void;
  /** 3 renk slot state. */
  slots: Record<RouletteColor, ColorSlot>;
  onPlaceBet: (color: RouletteColor) => void;
  sessionReady: boolean;
  /** Her renge ait bahisçi listesi — color button'un altında gösterilir. */
  bettorsByColor: Record<RouletteColor, { bettor: LiveBettor; bet: LiveBettorBet }[]>;
  myPlayerId: string | null;
  totalPotCC: bigint;
  totalBettorsCount: number;
  isRoundActive: boolean;
}

const COLOR_BG: Record<RouletteColor, string> = {
  red: '#dc2626',
  green: '#10b981',
  black: '#1f2937',
};
const COLOR_BG_SOFT: Record<RouletteColor, string> = {
  red: 'rgba(220,38,38,0.10)',
  green: 'rgba(16,185,129,0.10)',
  black: 'rgba(31,41,55,0.10)',
};

const QUICK = [
  { label: '½', op: (v: bigint) => v / 2n },
  { label: '2×', op: (v: bigint) => v * 2n },
];

/** Quick add chips — değer cents olarak (100 cents = $1). */
const QUICK_ADD: { label: string; cents: bigint }[] = [
  { label: '+$1', cents: 100n },
  { label: '+$10', cents: 1_000n },
  { label: '+$100', cents: 10_000n },
];

/** USD dolar string (örn "1.50") → cent integer (150n). Boş ya da hatalı → null. */
function parseUsdToCents(s: string): bigint | null {
  const t = s.trim().replace(/,/g, '');
  if (t === '') return null;
  if (!/^\d+(?:\.\d{0,2})?$/.test(t)) return null;
  const [whole, frac = ''] = t.split('.');
  const fracPadded = (frac + '00').slice(0, 2);
  try {
    const v = BigInt(whole ?? '0') * 100n + BigInt(fracPadded);
    return v >= 0n ? v : null;
  } catch {
    return null;
  }
}

/** Cent integer → kullanıcı düzenleyebileceği "1.00" formatı. */
function centsToInputStr(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const dollars = abs / 100n;
  const rem = abs % 100n;
  return `${negative ? '-' : ''}${dollars.toString()}.${rem.toString().padStart(2, '0')}`;
}

export function BetPanel({
  phase, winningColor, balance, mode, onModeChange,
  betInput, onBetInputChange,
  selectedSkinCount, selectedSkinValueCC, onClearSkinSelection,
  slots, onPlaceBet,
  sessionReady,
  bettorsByColor, myPlayerId, totalPotCC, totalBettorsCount, isRoundActive,
}: Props) {
  const isBetting = phase === 'betting';
  const anyBetPlaced = (Object.keys(slots) as RouletteColor[]).some(
    (c) => slots[c].activeBetCC > 0n || slots[c].pendingBet,
  );

  return (
    <div
      className="relative flex flex-col gap-3 rounded-[14px] border p-4"
      style={{
        background: 'var(--color-surface-primary)',
        borderColor: 'var(--color-border-default)',
      }}
    >
      {/* Üst kenar accent */}
      <div
        className="absolute left-4 right-4 top-0 h-[2px]"
        style={{ background: 'var(--color-accent)' }}
      />

      {/* Header: tabs */}
      <div className="flex items-center gap-2">
        <div
          className="grid flex-1 grid-cols-2 gap-[3px] rounded-[10px] border p-[3px]"
          style={{ background: 'var(--color-surface-tertiary)', borderColor: 'var(--color-border-subtle)' }}
        >
          {(['cc', 'skin'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => { sfxClick(); onModeChange(m); }}
              disabled={anyBetPlaced && mode !== m}
              className="rounded-lg py-2.5 text-[12px] font-bold uppercase transition-colors disabled:opacity-50"
              style={{
                letterSpacing: '0.06em',
                background: mode === m ? 'var(--color-accent)' : 'transparent',
                color: mode === m ? 'var(--color-label-inverted)' : 'var(--color-label-secondary)',
              }}
            >
              {m === 'cc' ? 'USD ile' : 'Skin ile'}
            </button>
          ))}
        </div>
      </div>

      {/* Tek tutar input (CC mode) ya da skin özet (skin mode) */}
      {mode === 'cc' ? (
        <CcAmountInput
          balance={balance}
          betInput={betInput}
          onBetInputChange={onBetInputChange}
          disabled={!isBetting}
        />
      ) : (
        <SkinAmountSummary
          selectedSkinCount={selectedSkinCount}
          selectedSkinValueCC={selectedSkinValueCC}
          onClearSkinSelection={onClearSkinSelection}
        />
      )}

      {/* Özet bar — oyuncu sayısı + toplam pot */}
      <div
        className="flex items-center justify-between rounded-[10px] border px-3 py-2"
        style={{
          background: 'var(--color-surface-tertiary)',
          borderColor: 'var(--color-border-subtle)',
        }}
      >
        <div className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--color-label-secondary)' }}>
          <span
            className="inline-block size-[6px] rounded-full"
            style={{
              background: isRoundActive ? 'var(--color-win)' : 'var(--color-label-tertiary)',
              boxShadow: isRoundActive ? '0 0 0 3px rgba(34,160,107,0.20)' : 'none',
              animation: isRoundActive ? 'crash-pulse 1.6s infinite' : 'none',
            }}
          />
          <b className="tabular-nums" style={{ color: 'var(--color-label-primary)' }}>{totalBettorsCount}</b>
          <span>oyuncu</span>
        </div>
        <div className="text-[11px]" style={{ color: 'var(--color-label-secondary)' }}>
          Toplam pot:{' '}
          <b className="tabular-nums" style={{ color: 'var(--color-label-primary)' }}>{formatUsd(totalPotCC)}</b>
        </div>
      </div>

      {/* 3 renk butonu + altında bahisçi listeleri */}
      <div className="grid grid-cols-3 gap-2">
        {(['green', 'red', 'black'] as const).map((c) => (
          <div key={c} className="flex min-w-0 flex-col gap-1.5">
            <ColorButton
              color={c}
              slot={slots[c]}
              mode={mode}
              balance={balance}
              betInput={betInput}
              phase={phase}
              winningColor={winningColor}
              sessionReady={sessionReady}
              selectedSkinCount={selectedSkinCount}
              selectedSkinValueCC={selectedSkinValueCC}
              onPlaceBet={() => onPlaceBet(c)}
            />
            <BettorList
              color={c}
              entries={bettorsByColor[c] ?? []}
              myPlayerId={myPlayerId}
              isWinner={phase === 'resolved' && winningColor === c}
              isAnyWinnerKnown={phase === 'resolved' && winningColor !== null}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

// =====================================================================
// Renk başına bahisçi listesi — button'un hemen altında
// =====================================================================

const COLOR_BG_LIST: Record<RouletteColor, string> = {
  red: '#dc2626',
  green: '#10b981',
  black: '#1f2937',
};

const MAX_BETTORS_PER_COLOR = 14;

function BettorList({
  color, entries, myPlayerId, isWinner, isAnyWinnerKnown,
}: {
  color: RouletteColor;
  entries: { bettor: LiveBettor; bet: LiveBettorBet }[];
  myPlayerId: string | null;
  isWinner: boolean;
  isAnyWinnerKnown: boolean;
}) {
  const meta = COLOR_BG_LIST[color];
  const dim = isAnyWinnerKnown && !isWinner;
  return (
    <div
      className="overflow-hidden rounded-[10px] border"
      style={{
        background: 'var(--color-surface-primary)',
        borderColor: 'var(--color-border-subtle)',
        opacity: dim ? 0.45 : 1,
        transition: 'opacity 250ms',
      }}
    >
      {entries.length === 0 ? (
        <div
          className="px-2 py-3 text-center text-[10px]"
          style={{ color: 'var(--color-label-tertiary)' }}
        >
          henüz bahis yok
        </div>
      ) : (
        <ul className="max-h-[260px] overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
          {entries.slice(0, MAX_BETTORS_PER_COLOR).map(({ bettor, bet }) => {
            const isMe = bettor.playerId === myPlayerId;
            const betCC = BigInt(bet.betCC);
            const payoutCC = BigInt(bet.payoutCC);
            const net = payoutCC - betCC;
            const won = isWinner;
            const lost = isAnyWinnerKnown && !isWinner;
            const initial = bettor.username.charAt(0).toUpperCase();
            return (
              <li
                key={`${bettor.playerId}:${bet.color}`}
                className={cn('flex items-center justify-between px-2 py-[5px] text-[10.5px]')}
                style={{
                  borderBottom: '1px solid var(--color-border-subtle)',
                  background: isMe ? 'var(--color-accent-soft)' : 'transparent',
                }}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="grid size-[16px] shrink-0 place-items-center rounded-full border-[1.5px] text-[8px] font-bold"
                    style={{
                      background: 'var(--color-surface-primary)',
                      borderColor: meta,
                      color: meta,
                    }}
                  >
                    {initial}
                  </span>
                  <span
                    className="truncate font-semibold"
                    style={{ color: 'var(--color-label-primary)' }}
                  >
                    {bettor.username}
                  </span>
                  {bet.mode === 'skin' && bet.skinCount > 0 && (
                    <span
                      className="rounded-[3px] px-1 text-[8px] font-bold"
                      style={{ background: 'rgba(136,71,255,0.12)', color: 'var(--color-rarity-restricted)' }}
                    >
                      {bet.skinCount}s
                    </span>
                  )}
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  {won && payoutCC > 0n ? (
                    <span className="font-bold" style={{ color: 'var(--color-win)' }}>+{formatUsd(net)}</span>
                  ) : lost ? (
                    <span className="line-through" style={{ color: 'var(--color-loss)', opacity: 0.7 }}>−{formatUsd(betCC)}</span>
                  ) : (
                    <span className="font-bold" style={{ color: 'var(--color-label-primary)' }}>{formatUsd(betCC)}</span>
                  )}
                </div>
              </li>
            );
          })}
          {entries.length > MAX_BETTORS_PER_COLOR && (
            <li
              className="px-2 py-1 text-center text-[9px] font-semibold"
              style={{ color: 'var(--color-label-tertiary)' }}
            >
              +{entries.length - MAX_BETTORS_PER_COLOR} kişi daha
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

// =====================================================================
// CC tutar input — Crash'teki gibi büyük number + quick chips
// =====================================================================

function CcAmountInput({
  balance, betInput, onBetInputChange, disabled,
}: {
  balance: bigint;
  betInput: string;
  onBetInputChange: (v: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div
        className="flex items-baseline justify-center gap-1 rounded-[10px] border px-4 py-3"
        style={{ background: 'var(--color-surface-tertiary)', borderColor: 'var(--color-border-subtle)' }}
      >
        <span className="text-[20px] font-bold" style={{ color: 'var(--color-label-secondary)' }}>$</span>
        <input
          value={betInput}
          onChange={(e) => {
            // Sadece rakam ve tek bir nokta kabul et, en fazla 2 ondalık
            const raw = e.target.value.replace(/[^\d.]/g, '');
            const dotIdx = raw.indexOf('.');
            let next = raw;
            if (dotIdx !== -1) {
              const intPart = raw.slice(0, dotIdx).replace(/\./g, '');
              const fracPart = raw.slice(dotIdx + 1).replace(/\./g, '').slice(0, 2);
              next = `${intPart}.${fracPart}`;
            }
            onBetInputChange(next);
          }}
          inputMode="decimal"
          className="bg-transparent text-center text-[24px] font-bold tracking-tight tabular-nums outline-none"
          style={{ color: 'var(--color-label-primary)', width: `${Math.max(3, betInput.length)}ch` }}
          placeholder="0.00"
          disabled={disabled}
        />
      </div>
      <div className="grid grid-cols-5 gap-1">
        {QUICK.map((q) => (
          <button
            key={q.label}
            type="button"
            disabled={disabled}
            onClick={() => {
              sfxClick();
              const cents = parseUsdToCents(betInput) ?? 0n;
              onBetInputChange(centsToInputStr(q.op(cents)));
            }}
            className="rounded-[7px] border py-1.5 text-[11px] font-semibold transition-colors hover:!border-[color:var(--color-accent)] disabled:opacity-40"
            style={{
              background: 'var(--color-surface-primary)',
              borderColor: 'var(--color-border-subtle)',
              color: 'var(--color-label-primary)',
            }}
          >
            {q.label}
          </button>
        ))}
        {QUICK_ADD.map((q) => (
          <button
            key={q.label}
            type="button"
            disabled={disabled}
            onClick={() => {
              sfxClick();
              const cents = parseUsdToCents(betInput) ?? 0n;
              onBetInputChange(centsToInputStr(cents + q.cents));
            }}
            className="rounded-[7px] border py-1.5 text-[11px] font-semibold transition-colors hover:!border-[color:var(--color-accent)] disabled:opacity-40"
            style={{
              background: 'var(--color-surface-primary)',
              borderColor: 'var(--color-border-subtle)',
              color: 'var(--color-label-primary)',
            }}
          >
            {q.label}
          </button>
        ))}
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            sfxClick();
            const MAX_BET_CENTS = 100_000n;
            const cap = balance < MAX_BET_CENTS ? balance : MAX_BET_CENTS;
            onBetInputChange(centsToInputStr(cap));
          }}
          className="rounded-[7px] border py-1.5 text-[11px] font-bold disabled:opacity-40"
          style={{
            background: 'var(--color-surface-primary)',
            borderColor: 'var(--color-border-subtle)',
            color: 'var(--color-label-primary)',
          }}
        >
          MAX
        </button>
      </div>
    </div>
  );
}

// =====================================================================
// Skin amount summary — sol panelden seçilen skinler
// =====================================================================

function SkinAmountSummary({
  selectedSkinCount, selectedSkinValueCC, onClearSkinSelection,
}: {
  selectedSkinCount: number;
  selectedSkinValueCC: bigint;
  onClearSkinSelection: () => void;
}) {
  if (selectedSkinCount === 0) {
    return (
      <div
        className="rounded-[10px] border-[1.5px] border-dashed px-3 py-3 text-center text-[12px]"
        style={{ borderColor: 'var(--color-border-default)', color: 'var(--color-label-tertiary)' }}
      >
        Sol panelden skin seç
      </div>
    );
  }
  return (
    <div
      className="flex items-center justify-between rounded-[10px] border px-4 py-3"
      style={{ background: 'var(--color-surface-tertiary)', borderColor: 'var(--color-border-subtle)' }}
    >
      <div className="text-[20px] font-extrabold tabular-nums" style={{ color: 'var(--color-label-primary)' }}>
        {selectedSkinCount} skin
      </div>
      <div className="text-right">
        <div className="text-[16px] font-bold tabular-nums" style={{ color: 'var(--color-label-primary)' }}>
          {formatUsd(selectedSkinValueCC)}
        </div>
        <button
          type="button"
          onClick={() => { sfxClick(); onClearSkinSelection(); }}
          className="text-[9px] font-semibold uppercase hover:underline"
          style={{ letterSpacing: '0.10em', color: 'var(--color-label-secondary)' }}
        >
          Temizle
        </button>
      </div>
    </div>
  );
}

// =====================================================================
// Color button — "BAHİS YAP" + multiplier + alt çizgi (oyuncu sayısı)
// =====================================================================

function ColorButton({
  color, slot, mode, balance, betInput, phase, winningColor, sessionReady,
  selectedSkinCount, selectedSkinValueCC,
  onPlaceBet,
}: {
  color: RouletteColor;
  slot: ColorSlot;
  mode: BetMode;
  balance: bigint;
  betInput: string;
  phase: WheelPhase;
  winningColor: RouletteColor | null;
  sessionReady: boolean;
  selectedSkinCount: number;
  selectedSkinValueCC: bigint;
  onPlaceBet: () => void;
}) {
  const isBetting = phase === 'betting';
  const inRound = slot.activeBetCC > 0n || slot.pendingBet;
  const isWinner = phase === 'resolved' && winningColor === color && slot.activeBetCC > 0n;
  const isLoser = phase === 'resolved' && winningColor !== color && slot.activeBetCC > 0n;
  const isOtherWinner = phase === 'resolved' && winningColor === color && slot.activeBetCC === 0n;
  const isOtherLoser = phase === 'resolved' && winningColor !== null && winningColor !== color && slot.activeBetCC === 0n;
  const mult = PAYOUT_MULTIPLIER[color];

  // Aksiyon disabled mı?
  let disabled = !sessionReady || !isBetting || inRound;
  if (mode === 'cc') {
    const stake = parseUsdToCents(betInput) ?? 0n;
    if (stake < 10n) disabled = true;
    if (stake > balance) disabled = true;
  } else {
    if (selectedSkinCount === 0) disabled = true;
    if (selectedSkinValueCC < 10n) disabled = true;
  }

  // CTA label/sublabel
  let topLabel: string;
  let bottomLabel: string;
  if (isWinner) {
    topLabel = 'KAZANDIN';
    bottomLabel = `+${formatUsd(slot.payoutCC - slot.activeBetCC)}`;
  } else if (isLoser) {
    topLabel = 'KAYIP';
    bottomLabel = `−${formatUsd(slot.activeBetCC)}`;
  } else if (inRound) {
    topLabel = 'BAHİS KONDU';
    bottomLabel = `${formatUsd(slot.activeBetCC)}`;
  } else {
    topLabel = 'BAHİS YAP';
    bottomLabel = `${mult}×`;
  }

  // Renkler ve görsel state
  const ctaRef = useRef<HTMLButtonElement | null>(null);
  const lastVariantRef = useRef<string>('idle');
  const currentVariant = isWinner ? 'won' : isLoser ? 'lost' : inRound ? 'placed' : 'idle';
  useEffect(() => {
    if (lastVariantRef.current !== currentVariant) {
      lastVariantRef.current = currentVariant;
      const el = ctaRef.current;
      if (el !== null && (currentVariant === 'idle' || currentVariant === 'won')) {
        el.style.animation = 'none';
        void el.offsetWidth;
        el.style.animation = 'crash-cashout-pop 420ms ease-out';
      }
    }
  }, [currentVariant]);

  // Visual treatment
  const showAsDim = isOtherWinner || isOtherLoser;
  const cardOpacity = showAsDim ? 0.45 : 1;

  let buttonBg: string;
  let buttonBorder: string;
  let buttonShadow: string;
  let topColor = '#fff';
  let bottomColor = 'rgba(255,255,255,0.85)';

  if (isWinner) {
    buttonBg = 'rgba(16,185,129,0.12)';
    buttonBorder = 'rgba(16,185,129,0.4)';
    buttonShadow = 'none';
    topColor = '#34d399';
    bottomColor = '#34d399';
  } else if (isLoser) {
    buttonBg = 'rgba(244,63,94,0.12)';
    buttonBorder = 'rgba(244,63,94,0.32)';
    buttonShadow = 'none';
    topColor = '#f87171';
    bottomColor = 'rgba(248,113,113,0.85)';
  } else if (inRound) {
    // Bahis konuldu — yarı dolu, aksent border
    buttonBg = COLOR_BG_SOFT[color];
    buttonBorder = COLOR_BG[color];
    buttonShadow = `0 0 0 1px ${COLOR_BG[color]}`;
    topColor = COLOR_BG[color];
    bottomColor = COLOR_BG[color];
  } else {
    // Idle — dolu renk
    buttonBg = COLOR_BG[color];
    buttonBorder = COLOR_BG[color];
    buttonShadow = `0 4px 12px ${COLOR_BG[color]}66`;
  }

  return (
    <div className="flex flex-col gap-1" style={{ opacity: cardOpacity, transition: 'opacity 300ms' }}>
      <button
        ref={ctaRef}
        type="button"
        disabled={disabled}
        onClick={() => { if (!disabled) { sfxClick(); onPlaceBet(); } }}
        className="relative flex items-center justify-between overflow-hidden rounded-[14px] border-[2px] px-3 py-2.5 transition-transform active:translate-y-px disabled:cursor-not-allowed disabled:active:translate-y-0"
        style={{
          background: buttonBg,
          borderColor: buttonBorder,
          boxShadow: disabled && !inRound && !isWinner ? 'none' : buttonShadow,
          minHeight: 68,
          opacity: disabled && !inRound && !isWinner && !isLoser ? 0.7 : 1,
        }}
      >
        {/* Inner highlight ring */}
        {!inRound && !isLoser && (
          <span
            className="pointer-events-none absolute inset-px rounded-[12px]"
            style={{ border: '1px solid rgba(255,255,255,0.18)' }}
            aria-hidden
          />
        )}

        {/* Sol: ikon kutusu */}
        <span
          className="relative grid size-[40px] shrink-0 place-items-center rounded-[10px]"
          style={{
            background: isWinner
              ? 'rgba(16,185,129,0.18)'
              : isLoser
                ? 'rgba(244,63,94,0.16)'
                : inRound
                  ? COLOR_BG[color]
                  : 'rgba(255,255,255,0.18)',
          }}
        >
          <ColorIcon
            color={color}
            size={22}
            fill={isWinner ? '#34d399' : isLoser ? '#f87171' : '#fff'}
          />
        </span>

        {/* Orta: label + multiplier birlikte, gerçekten ortalanmış */}
        <span className="relative flex flex-1 flex-col items-center justify-center gap-0.5 px-2">
          <span
            className="text-[13px] font-bold tabular-nums"
            style={{ color: topColor, letterSpacing: '0.02em' }}
          >
            {topLabel}
          </span>
          <span
            className="text-[12px] font-extrabold tabular-nums"
            style={{ color: bottomColor, letterSpacing: '0.02em' }}
          >
            {bottomLabel}
          </span>
        </span>

        {/* Sağda boş spacer — ikon ile dengeli görünüm için aynı genişlik */}
        <span className="size-[40px] shrink-0" aria-hidden />
      </button>
    </div>
  );
}
