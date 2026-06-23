'use client';

import { useMemo } from 'react';
import { formatUsd } from '@/lib/format';
import { DiceFaceSvg } from './dice-face-svg';

export type BetMode = 'cc' | 'skin';
export type PanelPhase = 'idle' | 'rolling' | 'settled-win' | 'settled-bust';

interface Props {
  mode: BetMode;
  onChangeMode: (mode: BetMode) => void;

  betInput: string;
  onChangeBetInput: (value: string) => void;
  balanceCC: bigint;

  guess: number;
  onChangeGuess: (g: number) => void;

  phase: PanelPhase;
  multiplier: number;
  onRoll: () => void;

  /** Skin mode (V2'de aktif olur, V1'de UI mevcut) */
  selectedSkinCount: number;
  selectedSkinValueCC: bigint;
  onClearSkins: () => void;
}

const QUICK_PRESETS: { cents: bigint; label: string }[] = [
  { cents: 100n, label: '+$1' },
  { cents: 1_000n, label: '+$10' },
  { cents: 10_000n, label: '+$100' },
];
const MIN_BET = 10n;
const MAX_BET = 100_000n; // $1,000

function parseUsdInput(s: string): bigint | null {
  const t = s.trim().replace(/,/g, '').replace(/^\$/, '');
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

function centsToUsdInput(cents: bigint): string {
  const abs = cents < 0n ? -cents : cents;
  const whole = abs / 100n;
  const rem = abs % 100n;
  return `${whole.toString()}.${rem.toString().padStart(2, '0')}`;
}

export function DiceBetPanel({
  mode, onChangeMode,
  betInput, onChangeBetInput, balanceCC,
  guess, onChangeGuess,
  phase, multiplier, onRoll,
  selectedSkinCount, selectedSkinValueCC, onClearSkins,
}: Props) {
  const isLocked = phase === 'rolling';

  const parsedBet = useMemo<bigint>(() => {
    if (mode === 'skin') return selectedSkinValueCC;
    return parseUsdInput(betInput) ?? 0n;
  }, [betInput, mode, selectedSkinValueCC]);

  const canRoll =
    phase === 'idle' &&
    (mode === 'cc'
      ? parsedBet >= MIN_BET && parsedBet <= balanceCC
      : selectedSkinCount > 0 && selectedSkinValueCC >= MIN_BET);

  const handleBetEdit = (raw: string) => {
    if (isLocked) return;
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    const safe = parts.length > 1 ? `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}` : cleaned;
    onChangeBetInput(safe);
  };
  const handleMultiply = (factor: number) => {
    const cents = parsedBet;
    const next = (cents * BigInt(Math.round(factor * 100))) / 100n;
    onChangeBetInput(centsToUsdInput(next > MAX_BET ? MAX_BET : next));
  };
  const handleAdd = (delta: bigint) => {
    const next = parsedBet + delta;
    onChangeBetInput(centsToUsdInput(next > MAX_BET ? MAX_BET : next));
  };
  const handleMax = () => {
    const cap = balanceCC < MAX_BET ? balanceCC : MAX_BET;
    onChangeBetInput(centsToUsdInput(cap));
  };

  const ctaLabel = (() => {
    if (!canRoll && phase === 'idle') {
      if (mode === 'cc' && parsedBet < MIN_BET) return 'Min $0.10';
      if (mode === 'cc' && parsedBet > balanceCC) return 'Bakiye yetersiz';
      if (mode === 'skin' && selectedSkinCount === 0) return 'Skin seç';
      return 'Bekleniyor';
    }
    if (phase === 'rolling') return 'Atılıyor…';
    return 'At';
  })();

  return (
    <div className="dice-betpanel">
      {/* Mode tabs */}
      <div className="dice-betpanel__modes">
        <button
          type="button"
          data-active={mode === 'cc'}
          disabled={isLocked}
          onClick={() => onChangeMode('cc')}
          className="dice-betpanel__tab"
        >
          USD
        </button>
        <button
          type="button"
          data-active={mode === 'skin'}
          disabled={isLocked}
          onClick={() => onChangeMode('skin')}
          className="dice-betpanel__tab"
        >
          Skin
        </button>
      </div>

      {/* Bet input */}
      <div className="dice-betpanel__group">
        <div className="dice-betpanel__labelRow">
          <span className="dice-betpanel__label">Bahis</span>
          <span className="dice-betpanel__balance">
            Bakiye <span className="dice-betpanel__balanceVal">{formatUsd(balanceCC)}</span>
          </span>
        </div>
        {mode === 'cc' ? (
          <>
            <div className="dice-betpanel__inputrow">
              <span className="dice-betpanel__ccTag">$</span>
              <input
                inputMode="decimal"
                value={betInput}
                onChange={(e) => handleBetEdit(e.target.value)}
                disabled={isLocked}
              />
            </div>
            <div className="dice-betpanel__chips">
              <button type="button" disabled={isLocked} onClick={() => handleMultiply(0.5)}>½</button>
              <button type="button" disabled={isLocked} onClick={() => handleMultiply(2)}>2×</button>
              {QUICK_PRESETS.map((p) => (
                <button key={p.label} type="button" disabled={isLocked} onClick={() => handleAdd(p.cents)}>
                  {p.label}
                </button>
              ))}
              <button type="button" disabled={isLocked} onClick={handleMax}>MAX</button>
            </div>
          </>
        ) : (
          <div className="dice-betpanel__skin">
            <div className="dice-betpanel__skinValue">
              {selectedSkinCount > 0
                ? `${selectedSkinCount} skin · ${formatUsd(selectedSkinValueCC)}`
                : 'Sağdan skin seç'}
            </div>
            {selectedSkinCount > 0 && (
              <button
                type="button"
                onClick={onClearSkins}
                disabled={isLocked}
                className="dice-betpanel__skinClear"
              >
                Temizle
              </button>
            )}
          </div>
        )}
      </div>

      {/* Guess picker 1-6 */}
      <div className="dice-betpanel__group">
        <div className="dice-betpanel__labelRow">
          <span className="dice-betpanel__label">Tahmin</span>
          <span className="dice-betpanel__multHint">
            Şans <span className="dice-betpanel__multHintVal">16.67%</span> · Ödül{' '}
            <span className="dice-betpanel__multHintVal">{multiplier.toFixed(2)}×</span>
          </span>
        </div>
        <div className="dice-betpanel__guessGrid">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <button
              key={n}
              type="button"
              data-active={n === guess}
              disabled={isLocked}
              onClick={() => onChangeGuess(n)}
              className="dice-betpanel__guess"
              aria-label={`${n} tahmin et`}
            >
              <span className="dice-betpanel__guessFace">
                <DiceFaceSvg value={n} bg={n === guess ? 'emerald' : 'obsidian'} />
              </span>
              <span className="dice-betpanel__guessNum">{n}</span>
            </button>
          ))}
        </div>
      </div>

      {/* CTA */}
      <button
        type="button"
        disabled={!canRoll}
        onClick={onRoll}
        className="dice-betpanel__cta"
        data-phase={phase}
      >
        <span className="dice-betpanel__ctaTitle">{ctaLabel}</span>
        {canRoll && (
          <span className="dice-betpanel__ctaSub">
            {formatUsd(parsedBet)} · {multiplier.toFixed(2)}×
          </span>
        )}
      </button>
    </div>
  );
}
