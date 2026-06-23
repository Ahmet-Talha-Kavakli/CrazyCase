'use client';

import { useMemo } from 'react';
import { formatUsd } from '@/lib/format';
import {
  MINES_GRID_SIZES,
  MINES_MIN_MINES,
  maxMinesFor,
  type MinesGridSize,
} from '@crazycase/game-mines';

export type BetMode = 'cc' | 'skin';

export type PanelPhase =
  | 'idle'
  | 'placing'
  | 'running'
  | 'cashing-out'
  | 'settled-win'
  | 'settled-bust';

interface Props {
  mode: BetMode;
  onChangeMode: (mode: BetMode) => void;

  betInput: string;
  onChangeBetInput: (value: string) => void;
  balanceCC: bigint;

  gridSize: MinesGridSize;
  onChangeGridSize: (size: MinesGridSize) => void;

  mineCount: number;
  onChangeMineCount: (count: number) => void;

  phase: PanelPhase;
  safeReveals: number;
  currentMultiplier: number;
  potentialPayoutCC: bigint;

  onStart: () => void;
  onCashout: () => void;
  selectedSkinCount: number;
  selectedSkinValueCC: bigint;
  onClearSkins: () => void;
}

const QUICK_BET_PRESETS: { cents: bigint; label: string }[] = [
  { cents: 100n, label: '+$1' },
  { cents: 1_000n, label: '+$10' },
  { cents: 10_000n, label: '+$100' },
];
const MIN_BET = 10n;

export function MinesBetPanel({
  mode,
  onChangeMode,
  betInput,
  onChangeBetInput,
  balanceCC,
  gridSize,
  onChangeGridSize,
  mineCount,
  onChangeMineCount,
  phase,
  safeReveals,
  currentMultiplier,
  potentialPayoutCC,
  onStart,
  onCashout,
  selectedSkinCount,
  selectedSkinValueCC,
  onClearSkins,
}: Props) {
  const isLocked =
    phase === 'placing' || phase === 'running' || phase === 'cashing-out';

  const parsedBet = useMemo<bigint>(() => {
    if (mode === 'skin') return selectedSkinValueCC;
    return parseUsdInput(betInput) ?? 0n;
  }, [betInput, mode, selectedSkinValueCC]);

  const canStart =
    (phase === 'idle' || phase === 'settled-win' || phase === 'settled-bust') &&
    (mode === 'cc'
      ? parsedBet >= MIN_BET && parsedBet <= balanceCC
      : selectedSkinCount > 0 && selectedSkinValueCC >= MIN_BET);
  const canCashout = phase === 'running' && safeReveals > 0;

  const handleBetEdit = (raw: string) => {
    if (isLocked) return;
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    const safe = parts.length > 1 ? `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}` : cleaned;
    onChangeBetInput(safe);
  };
  const handleMultiply = (factor: number) => {
    if (isLocked || mode !== 'cc') return;
    const current = parsedBet === 0n ? MIN_BET : parsedBet;
    const next =
      factor < 1 ? current / BigInt(Math.round(1 / factor)) : current * BigInt(factor);
    onChangeBetInput(centsToUsdInput(next < MIN_BET ? MIN_BET : next));
  };
  const handleMax = () => {
    if (isLocked || mode !== 'cc') return;
    const MAX_BET_CENTS = 100_000n; // $1,000
    const cap = balanceCC < MAX_BET_CENTS ? balanceCC : MAX_BET_CENTS;
    onChangeBetInput(cap < MIN_BET ? '0.00' : centsToUsdInput(cap));
  };
  const handleAdd = (preset: bigint) => {
    if (isLocked || mode !== 'cc') return;
    onChangeBetInput(centsToUsdInput(parsedBet + preset));
  };

  const maxMines = maxMinesFor(gridSize);
  const clampedMineCount = Math.min(mineCount, maxMines);

  return (
    <div className="mines-betpanel">
      <div className="mines-betpanel__modes" role="tablist">
        <button
          role="tab"
          type="button"
          aria-selected={mode === 'cc'}
          disabled={isLocked}
          onClick={() => onChangeMode('cc')}
          className="mines-betpanel__tab"
          data-active={mode === 'cc'}
        >
          USD
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={mode === 'skin'}
          disabled={isLocked}
          onClick={() => onChangeMode('skin')}
          className="mines-betpanel__tab"
          data-active={mode === 'skin'}
        >
          Skin
        </button>
      </div>

      {mode === 'cc' ? (
        <div className="mines-betpanel__group">
          <label className="mines-betpanel__label">
            Bahis
            <span className="mines-betpanel__hint">{formatUsd(balanceCC)}</span>
          </label>
          <div className="mines-betpanel__inputrow">
            <input
              type="text"
              inputMode="decimal"
              value={betInput}
              onChange={(e) => handleBetEdit(e.target.value)}
              disabled={isLocked}
              placeholder="0.00"
              aria-label="Bahis miktarı"
            />
            <span className="mines-betpanel__ccTag">$</span>
          </div>
          <div className="mines-betpanel__chips">
            <button type="button" disabled={isLocked} onClick={() => handleMultiply(0.5)}>½</button>
            <button type="button" disabled={isLocked} onClick={() => handleMultiply(2)}>2×</button>
            {QUICK_BET_PRESETS.map((p) => (
              <button key={p.label} type="button" disabled={isLocked} onClick={() => handleAdd(p.cents)}>
                {p.label}
              </button>
            ))}
            <button type="button" disabled={isLocked} onClick={handleMax}>MAX</button>
          </div>
        </div>
      ) : (
        <div className="mines-betpanel__group">
          <div className="mines-betpanel__skinSummary">
            <span>
              {selectedSkinCount === 0
                ? 'Envanterden skin seç'
                : `${selectedSkinCount} skin · ${formatUsd(selectedSkinValueCC)}`}
            </span>
            <button
              type="button"
              disabled={isLocked || selectedSkinCount === 0}
              onClick={onClearSkins}
              className="mines-betpanel__skinClear"
            >
              Temizle
            </button>
          </div>
        </div>
      )}

      <div className="mines-betpanel__group">
        <label className="mines-betpanel__label">Tarla</label>
        <div className="mines-betpanel__sizePresets">
          {MINES_GRID_SIZES.map((s) => (
            <button
              key={s}
              type="button"
              disabled={isLocked}
              data-active={gridSize === s}
              onClick={() => onChangeGridSize(s)}
            >
              {s}×{s}
            </button>
          ))}
        </div>
      </div>

      <div className="mines-betpanel__group">
        <label className="mines-betpanel__label">
          Mayın
          <span className="mines-betpanel__hint">{clampedMineCount} / {maxMines}</span>
        </label>
        <input
          type="range"
          min={MINES_MIN_MINES}
          max={maxMines}
          value={clampedMineCount}
          disabled={isLocked}
          onChange={(e) => onChangeMineCount(Number(e.target.value))}
          aria-label="Mayın sayısı"
          className="mines-betpanel__slider"
        />
      </div>

      <div className="mines-betpanel__action">
        {canCashout || phase === 'cashing-out' ? (
          <button
            type="button"
            className="mines-betpanel__btn mines-betpanel__btn--cashout"
            onClick={onCashout}
            disabled={phase === 'cashing-out'}
          >
            <span className="mines-betpanel__btnTitle">Çek</span>
            <span className="mines-betpanel__btnAmount">
              {formatUsd(potentialPayoutCC)}
            </span>
          </button>
        ) : (
          <button
            type="button"
            className="mines-betpanel__btn mines-betpanel__btn--start"
            onClick={onStart}
            disabled={!canStart}
          >
            Oyna
          </button>
        )}
      </div>
    </div>
  );
}

/** Kullanıcı USD inputu ("1.50") → cent bigint (150n). */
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

/** Cent bigint → input string "1.50" (no $ prefix). */
function centsToUsdInput(cents: bigint): string {
  const abs = cents < 0n ? -cents : cents;
  const whole = abs / 100n;
  const rem = abs % 100n;
  return `${whole.toString()}.${rem.toString().padStart(2, '0')}`;
}
