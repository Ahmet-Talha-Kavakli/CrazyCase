'use client';

import { useMemo } from 'react';
import Image from 'next/image';
import { ArrowDown, ArrowUp, Coins, Package, X } from 'lucide-react';
import { cn } from '@crazycase/ui/lib/cn';
import { formatUsd, rarityColor } from '@/lib/format';
import { CHIP_AMOUNTS_CC } from './lava-constants';
import type { InventoryItem } from '@/lib/store';

export type BetMode = 'cc' | 'skin';

interface Props {
  mode: BetMode;
  setMode: (m: BetMode) => void;
  betCC: bigint;
  setBetCC: (cc: bigint) => void;
  balanceCC: bigint;
  inventory: InventoryItem[];
  selectedSkinIds: string[];
  toggleSkinSelection: (instanceId: string) => void;
  clearSkinSelection: () => void;
  canBet: boolean;
  hasBetThisRound: boolean;
  isWaiting: boolean;
  busted: boolean;
  wonPayoutCC: bigint;
  isAutoBet: boolean;
  selectedCell: number | null;
  onPlaceBet: () => void;
}

export function LavaBetBar({
  mode,
  setMode,
  betCC,
  setBetCC,
  balanceCC,
  inventory,
  selectedSkinIds,
  toggleSkinSelection,
  clearSkinSelection,
  canBet,
  hasBetThisRound,
  isWaiting,
  busted,
  wonPayoutCC,
  isAutoBet,
  selectedCell,
  onPlaceBet,
}: Props) {
  const onInput = (raw: string) => {
    // Accept USD format ("1.50") → cent bigint (150n).
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    const safe = parts.length > 1 ? `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}` : cleaned;
    if (safe === '' || safe === '.') {
      setBetCC(0n);
      return;
    }
    if (!/^\d*(?:\.\d{0,2})?$/.test(safe)) return;
    const [whole = '', frac = ''] = safe.split('.');
    const fracPadded = (frac + '00').slice(0, 2);
    try {
      setBetCC(BigInt(whole === '' ? '0' : whole) * 100n + BigInt(fracPadded));
    } catch {
      // ignore
    }
  };

  const adjust = (mult: number) => {
    const base = betCC === 0n ? 100n : betCC;
    const next =
      mult >= 1
        ? base * BigInt(Math.round(mult))
        : base / BigInt(Math.round(1 / mult));
    setBetCC(next < 10n ? 10n : next);
  };

  const inputEnabled = !hasBetThisRound && !isWaiting && mode === 'cc';

  // Total skin value
  const selectedSkinValueCC = useMemo(() => {
    return inventory
      .filter((i) => selectedSkinIds.includes(i.instanceId))
      .reduce((sum, i) => sum + i.skin.priceCC, 0n);
  }, [inventory, selectedSkinIds]);

  const effectiveBetCC = mode === 'skin' ? selectedSkinValueCC : betCC;

  // Determine primary button content
  const primary = renderPrimary({
    busted,
    wonPayoutCC,
    isAutoBet,
    hasBetThisRound,
    isWaiting,
    mode,
    effectiveBetCC,
    balanceCC,
    selectedCell,
    canBet,
    selectedSkinIds,
    onPlaceBet,
  });

  return (
    <div className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-tertiary)] p-3">
      {/* Mode toggle */}
      <div className="mb-3 inline-flex rounded-lg border border-[var(--color-border-default)] bg-[var(--color-surface-primary)] p-0.5">
        <button
          type="button"
          disabled={hasBetThisRound || isWaiting}
          onClick={() => setMode('cc')}
          className={cn(
            'flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-colors',
            mode === 'cc'
              ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
              : 'text-[var(--color-label-secondary)] hover:text-[var(--color-label-primary)]',
            (hasBetThisRound || isWaiting) && 'cursor-not-allowed opacity-50',
          )}
        >
          <Coins className="h-3.5 w-3.5" />
          USD
        </button>
        <button
          type="button"
          disabled={hasBetThisRound || isWaiting}
          onClick={() => setMode('skin')}
          className={cn(
            'flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-colors',
            mode === 'skin'
              ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
              : 'text-[var(--color-label-secondary)] hover:text-[var(--color-label-primary)]',
            (hasBetThisRound || isWaiting) && 'cursor-not-allowed opacity-50',
          )}
        >
          <Package className="h-3.5 w-3.5" />
          Skin
        </button>
      </div>

      {mode === 'cc' ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex flex-1 flex-col gap-2">
            <div className="flex items-center gap-2">
              <div
                className={cn(
                  'flex flex-1 items-center gap-2 rounded-xl border bg-[var(--color-surface-primary)] px-3 py-2',
                  inputEnabled
                    ? 'border-[var(--color-border-default)]'
                    : 'border-[var(--color-border-subtle)] opacity-60',
                )}
              >
                <Coins className="h-4 w-4 text-[var(--color-label-tertiary)]" />
                <input
                  type="text"
                  inputMode="decimal"
                  value={betCC === 0n ? '' : centsToUsdInput(betCC)}
                  onChange={(e) => onInput(e.target.value)}
                  disabled={!inputEnabled}
                  placeholder="1.00"
                  className="flex-1 bg-transparent text-base font-semibold text-[var(--color-label-primary)] outline-none placeholder:text-[var(--color-label-quaternary)]"
                />
                <span className="text-xs font-medium text-[var(--color-label-tertiary)]">$</span>
              </div>
              <button
                type="button"
                disabled={!inputEnabled}
                onClick={() => adjust(0.5)}
                className="rounded-lg border border-[var(--color-border-default)] bg-[var(--color-surface-primary)] px-3 py-2 text-xs font-semibold text-[var(--color-label-secondary)] transition-colors hover:bg-[var(--color-surface-tertiary)] disabled:opacity-50"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!inputEnabled}
                onClick={() => adjust(2)}
                className="rounded-lg border border-[var(--color-border-default)] bg-[var(--color-surface-primary)] px-3 py-2 text-xs font-semibold text-[var(--color-label-secondary)] transition-colors hover:bg-[var(--color-surface-tertiary)] disabled:opacity-50"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CHIP_AMOUNTS_CC.map((amount) => (
                <button
                  key={amount.toString()}
                  type="button"
                  disabled={!inputEnabled}
                  onClick={() => setBetCC(amount)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                    betCC === amount
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
                      : 'border-[var(--color-border-subtle)] bg-[var(--color-surface-primary)] text-[var(--color-label-secondary)] hover:bg-[var(--color-surface-tertiary)]',
                    !inputEnabled && 'cursor-not-allowed opacity-50',
                  )}
                >
                  {formatUsd(amount)}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-1 items-stretch">{primary}</div>
        </div>
      ) : (
        <SkinPicker
          inventory={inventory}
          selectedSkinIds={selectedSkinIds}
          toggleSkinSelection={toggleSkinSelection}
          clearSkinSelection={clearSkinSelection}
          selectedSkinValueCC={selectedSkinValueCC}
          locked={hasBetThisRound || isWaiting}
          primary={primary}
        />
      )}
    </div>
  );
}

interface PrimaryArgs {
  busted: boolean;
  wonPayoutCC: bigint;
  isAutoBet: boolean;
  hasBetThisRound: boolean;
  isWaiting: boolean;
  mode: BetMode;
  effectiveBetCC: bigint;
  balanceCC: bigint;
  selectedCell: number | null;
  canBet: boolean;
  selectedSkinIds: string[];
  onPlaceBet: () => void;
}

function renderPrimary(a: PrimaryArgs): React.ReactNode {
  const baseBoxClass =
    'flex-1 rounded-xl px-6 py-3 text-sm font-bold uppercase tracking-wide shadow-md text-center';

  if (a.wonPayoutCC > 0n) {
    return (
      <div
        className={cn(
          baseBoxClass,
          'bg-[var(--color-win-soft)] text-[var(--color-win)]',
        )}
      >
        Kazandın · +{formatUsd(a.wonPayoutCC)}
      </div>
    );
  }
  if (a.busted) {
    return (
      <div
        className={cn(baseBoxClass, 'bg-[var(--color-loss)] text-white')}
        style={{ backgroundColor: 'var(--color-loss)', color: '#ffffff' }}
      >
        Kaybettin
      </div>
    );
  }
  if (a.isAutoBet && a.hasBetThisRound) {
    return (
      <div
        className={cn(
          baseBoxClass,
          'bg-[var(--color-warning-soft)] text-[var(--color-warning)]',
        )}
      >
        Canın bitti · oto bahis kondu
      </div>
    );
  }
  if (a.hasBetThisRound || a.isWaiting) {
    return (
      <div
        className={cn(
          baseBoxClass,
          'bg-[var(--color-surface-quaternary)] text-[var(--color-label-secondary)]',
        )}
      >
        Bekle
      </div>
    );
  }

  // Active "Place bet"
  const lowBet = a.effectiveBetCC < 10n;
  const overBalance = a.mode === 'cc' && a.effectiveBetCC > a.balanceCC;
  const noSkinPicked = a.mode === 'skin' && a.selectedSkinIds.length === 0;
  const disabled =
    !a.canBet ||
    a.selectedCell === null ||
    lowBet ||
    overBalance ||
    noSkinPicked;
  const label =
    a.selectedCell === null
      ? 'Bir kutu seç'
      : a.mode === 'skin' && noSkinPicked
        ? 'Bir skin seç'
        : lowBet
          ? 'En az $0.10'
          : overBalance
            ? 'Yetersiz bakiye'
            : 'Bahis koy';
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={a.onPlaceBet}
      className={cn(
        baseBoxClass,
        'transition-all',
        disabled
          ? 'cursor-not-allowed bg-[var(--color-surface-quaternary)] text-[var(--color-label-primary)]'
          : 'bg-[var(--color-accent-deep)] text-white hover:bg-[var(--color-accent-pressed)] active:scale-[0.99]',
      )}
      style={
        disabled ? undefined : { backgroundColor: 'var(--color-accent-deep)', color: '#ffffff' }
      }
    >
      {label}
    </button>
  );
}

// ============================================================================
// Skin picker
// ============================================================================

interface SkinPickerProps {
  inventory: InventoryItem[];
  selectedSkinIds: string[];
  toggleSkinSelection: (id: string) => void;
  clearSkinSelection: () => void;
  selectedSkinValueCC: bigint;
  locked: boolean;
  primary: React.ReactNode;
}

function SkinPicker({
  inventory,
  selectedSkinIds,
  toggleSkinSelection,
  clearSkinSelection,
  selectedSkinValueCC,
  locked,
  primary,
}: SkinPickerProps) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
      {/* Left: inventory thumbs (horizontal scroll) */}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-center justify-between rounded-lg bg-[var(--color-surface-primary)] px-2.5 py-1.5">
          <div className="flex items-baseline gap-1.5 text-xs">
            <span className="text-[var(--color-label-tertiary)]">Seçili:</span>
            <span className="font-bold text-[var(--color-label-primary)]">
              {selectedSkinIds.length}
            </span>
            <span className="text-[var(--color-label-tertiary)]">·</span>
            <span className="font-bold text-[var(--color-accent)]">
              {formatUsd(selectedSkinValueCC)}
            </span>
          </div>
          {selectedSkinIds.length > 0 && !locked && (
            <button
              type="button"
              onClick={clearSkinSelection}
              className="rounded-md p-1 text-[var(--color-label-secondary)] hover:bg-[var(--color-surface-tertiary)]"
              aria-label="Temizle"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {inventory.length === 0 ? (
          <div className="flex h-14 items-center justify-center rounded-lg border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-surface-primary)] px-3 text-[11px] text-[var(--color-label-tertiary)]">
            Envanterin boş — önce skin kazan
          </div>
        ) : (
          <div className="flex gap-1.5 overflow-x-auto pb-1 [&::-webkit-scrollbar]:hidden">
            {inventory.map((item) => {
              const isSelected = selectedSkinIds.includes(item.instanceId);
              return (
                <button
                  key={item.instanceId}
                  type="button"
                  disabled={locked}
                  onClick={() => toggleSkinSelection(item.instanceId)}
                  className={cn(
                    'group relative flex h-14 w-20 shrink-0 flex-col items-center justify-center rounded-lg border bg-[var(--color-surface-primary)] p-1 transition-all',
                    isSelected
                      ? 'border-[var(--color-accent)] ring-1 ring-[var(--color-accent-soft)]'
                      : 'border-[var(--color-border-subtle)] hover:border-[var(--color-border-default)]',
                    locked && 'cursor-not-allowed opacity-60',
                  )}
                  style={{
                    boxShadow: isSelected
                      ? `inset 0 -2px 0 ${rarityColor(item.skin.rarity)}`
                      : undefined,
                  }}
                  title={`${item.skin.name} · ${formatUsd(item.skin.priceCC)}`}
                >
                  <div className="relative h-7 w-full">
                    <Image
                      src={item.skin.imageUrl}
                      alt={item.skin.name}
                      fill
                      sizes="80px"
                      className="object-contain"
                    />
                  </div>
                  <span
                    className="text-[9px] font-bold leading-none"
                    style={{ color: rarityColor(item.skin.rarity) }}
                  >
                    {formatUsd(item.skin.priceCC)}
                  </span>
                  {isSelected && (
                    <span className="absolute right-0.5 top-0.5 flex h-3 w-3 items-center justify-center rounded-full bg-[var(--color-accent)] text-[8px] font-bold text-white">
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: primary button, matching CC mode height */}
      <div className="flex min-w-[160px] items-stretch sm:max-w-[260px] sm:flex-1">{primary}</div>
    </div>
  );
}

/** Cent bigint → input string "1.50" (no $ prefix). */
function centsToUsdInput(cents: bigint): string {
  const abs = cents < 0n ? -cents : cents;
  const whole = abs / 100n;
  const rem = abs % 100n;
  return `${whole.toString()}.${rem.toString().padStart(2, '0')}`;
}
