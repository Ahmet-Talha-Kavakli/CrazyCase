'use client';

import { useMemo } from 'react';
import { formatUsd } from '@/lib/format';
import {
  TOWER_DIFFICULTIES,
  type TowerDifficulty,
} from '@crazycase/game-tower';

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

  difficulty: TowerDifficulty;
  onChangeDifficulty: (d: TowerDifficulty) => void;

  phase: PanelPhase;
  safeRows: number;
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

const DIFFICULTY_LABEL: Record<TowerDifficulty, string> = {
  easy: 'Kolay',
  medium: 'Orta',
  hard: 'Zor',
};

export function TowerBetPanel({
  mode,
  onChangeMode,
  betInput,
  onChangeBetInput,
  balanceCC,
  difficulty,
  onChangeDifficulty,
  phase,
  safeRows,
  currentMultiplier,
  potentialPayoutCC,
  onStart,
  onCashout,
  selectedSkinCount,
  selectedSkinValueCC,
  onClearSkins,
}: Props) {
  const isLocked =
    phase === 'placing' ||
    phase === 'running' ||
    phase === 'cashing-out' ||
    phase === 'settled-win' ||
    phase === 'settled-bust';

  const parsedBet = useMemo<bigint>(() => {
    if (mode === 'skin') return selectedSkinValueCC;
    return parseUsdInput(betInput) ?? 0n;
  }, [betInput, mode, selectedSkinValueCC]);

  const canStart =
    phase === 'idle' &&
    (mode === 'cc'
      ? parsedBet >= MIN_BET && parsedBet <= balanceCC
      : selectedSkinCount > 0 && selectedSkinValueCC >= MIN_BET);
  const canCashout = phase === 'running' && safeRows > 0;

  const handleBetEdit = (raw: string) => {
    if (isLocked) return;
    // Allow digits + single decimal point, up to 2 decimal places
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

  return (
    <div className="tower-betpanel">
      <div className="tower-betpanel__modes" role="tablist">
        <button
          role="tab"
          type="button"
          aria-selected={mode === 'cc'}
          disabled={isLocked}
          onClick={() => onChangeMode('cc')}
          className="tower-betpanel__tab"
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
          className="tower-betpanel__tab"
          data-active={mode === 'skin'}
        >
          Skin
        </button>
      </div>

      {mode === 'cc' ? (
        <div className="tower-betpanel__group">
          <label className="tower-betpanel__label">
            Bahis
            <span className="tower-betpanel__hint">{formatUsd(balanceCC)}</span>
          </label>
          <div className="tower-betpanel__inputrow">
            <input
              type="text"
              inputMode="decimal"
              value={betInput}
              onChange={(e) => handleBetEdit(e.target.value)}
              disabled={isLocked}
              placeholder="0.00"
              aria-label="Bahis miktarı"
            />
            <span className="tower-betpanel__ccTag">$</span>
          </div>
          <div className="tower-betpanel__chips">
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
        <div className="tower-betpanel__group">
          <div className="tower-betpanel__skinSummary">
            <span>
              {selectedSkinCount === 0
                ? 'Envanterden skin seç'
                : `${selectedSkinCount} skin · ${formatUsd(selectedSkinValueCC)}`}
            </span>
            <button
              type="button"
              disabled={isLocked || selectedSkinCount === 0}
              onClick={onClearSkins}
              className="tower-betpanel__skinClear"
            >
              Temizle
            </button>
          </div>
        </div>
      )}

      <div className="tower-betpanel__group">
        <label className="tower-betpanel__label">Zorluk</label>
        <div className="tower-betpanel__diffPresets">
          {TOWER_DIFFICULTIES.map((d) => (
            <button
              key={d}
              type="button"
              disabled={isLocked}
              data-active={difficulty === d}
              onClick={() => onChangeDifficulty(d)}
            >
              <span className="tower-betpanel__diffLabel">{DIFFICULTY_LABEL[d]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="tower-betpanel__action">
        {canCashout || phase === 'cashing-out' ? (
          <button
            type="button"
            className="tower-betpanel__btn tower-betpanel__btn--cashout"
            onClick={onCashout}
            disabled={phase === 'cashing-out'}
          >
            <span className="tower-betpanel__btnTitle">Çek</span>
            <span className="tower-betpanel__btnAmount">
              {formatUsd(potentialPayoutCC)} · {currentMultiplier.toFixed(2)}×
            </span>
          </button>
        ) : (
          <button
            type="button"
            className="tower-betpanel__btn tower-betpanel__btn--start"
            onClick={() => {
              // eslint-disable-next-line no-console
              console.log('[tower] Oyna clicked', { canStart, phase, parsedBet: parsedBet.toString(), balanceCC: balanceCC.toString() });
              onStart();
            }}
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
