'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { formatUsd } from '@/lib/format';
import { sfxClick } from '@/lib/crash-audio';
import type { ChartPhase } from './crash-chart';

export type BetMode = 'cc' | 'skin';

export interface BetSlotState {
  /** Slot key — server tarafında userId:slot olur. 0..1 */
  slot: number;
  mode: BetMode;
  /** Raw user input, persists across keystrokes. */
  betInput: string;
  autoCashoutInput: string;
  /** Server'dan gelen aktif bahis (varsa) */
  activeBetCC: bigint;
  cashedOut: boolean;
  cashedOutAt: number | null;
  payoutCC: bigint;
  /** Optimistic: client placed, server snap henüz dönmedi */
  pendingBet: boolean;
  /**
   * Cashout commitment timestamp (ms epoch). When set, the slot is locked
   * into the cashout flow and the actual cashout fires after CASHOUT_DELAY_MS.
   * The multiplier keeps climbing during this window — Aviator-style risk.
   */
  cashoutPendingAt: number | null;
  /** Skin mode için seçili envanter id'leri (sadece slot 0 için) */
  selectedSkinIds: string[];
  selectedSkinValueCC: bigint;
}

interface Props {
  phase: ChartPhase;
  balance: bigint;
  liveMultiplier: number;
  signedIn: boolean;
  sessionReady: boolean;
  slots: BetSlotState[];
  onSlotChange: (slot: number, patch: Partial<BetSlotState>) => void;
  onPlaceBet: (slot: number) => void;
  onCancelBet: (slot: number) => void;
  onCashout: (slot: number) => void;
}

const QUICK = [
  { label: '½',   op: (v: bigint) => v / 2n },
  { label: '2×',  op: (v: bigint) => v * 2n },
  { label: '5×',  op: (v: bigint) => v * 5n },
];

/** USD inputu ("1.50") → cent bigint (150n). */
function parseBI(s: string): bigint | null {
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

/**
 * Parse the auto-cashout input ("1.10") to a number ≥ 1.01. Returns null on
 * invalid input. Mirrors the server-side validation in crash-room.ts so the
 * UI only treats values the server would also accept.
 */
function parseAutoTarget(raw: string): number | null {
  const t = raw.trim().replace(/,/g, '.').replace(/×/g, '').replace(/x$/i, '');
  if (t === '') return null;
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  if (n < 1.01 || n > 1000) return null;
  return n;
}

/** True iff a valid auto target is set AND the live multiplier reached it. */
function autoTargetReached(rawInput: string, liveMult: number): boolean {
  const target = parseAutoTarget(rawInput);
  if (target === null) return false;
  return liveMult >= target;
}

/** Cent integer → USD input string ("150n" → "1.50"). Quick chip op result için. */
function centsToInput(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const dollars = abs / 100n;
  const rem = abs % 100n;
  return `${negative ? '-' : ''}${dollars.toString()}.${rem.toString().padStart(2, '0')}`;
}

export function BetSlots(props: Props) {
  const { slots } = props;
  // Always render two slots side-by-side. If parent supplied only one, pad with the second.
  const slot0 = slots.find((s) => s.slot === 0);
  const slot1 = slots.find((s) => s.slot === 1);

  return (
    <div
      className="grid"
      style={{
        gridTemplateColumns: '1fr 1fr',
        gap: 1,
        background: 'rgba(255,255,255,0.06)',
        borderTop: '1px solid rgba(255,255,255,0.06)',
        fontFamily: 'var(--font-outfit)',
      }}
    >
      {slot0 ? <SingleSlot {...props} slotState={slot0} /> : <SlotPlaceholder />}
      {slot1 ? <SingleSlot {...props} slotState={slot1} /> : <SlotPlaceholder />}
    </div>
  );
}

function SlotPlaceholder() {
  return <div style={{ background: '#13161c' }} />;
}

function SingleSlot({
  phase, balance, liveMultiplier, signedIn, sessionReady,
  slotState, onSlotChange, onPlaceBet, onCancelBet, onCashout,
}: Props & { slotState: BetSlotState }) {
  const s = slotState;
  const isBetting = phase === 'betting';
  const isRunning = phase === 'running';
  const isCrashed = phase === 'crashed';
  const inRound = s.activeBetCC > 0n || s.pendingBet;

  type Cta =
    | { kind: 'signin' }
    | { kind: 'bet'; disabled: boolean; label: string }
    | { kind: 'cancel'; label: string }
    | { kind: 'cashout'; label: string }
    | { kind: 'cashout-pending'; label: string }
    | { kind: 'won'; label: string; sub: string }
    | { kind: 'lost'; label: string }
    | { kind: 'wait'; label: string };

  let cta: Cta;

  if (!signedIn) {
    cta = { kind: 'signin' };
  } else if (!sessionReady) {
    cta = { kind: 'wait', label: 'Bağlanılıyor…' };
  } else if (isRunning && inRound && !s.cashedOut && s.cashoutPendingAt !== null) {
    // User has committed to cashing out; the multiplier keeps climbing during
    // the delay window. Show the LIVE projected value so they feel the risk.
    const baseBet = s.activeBetCC > 0n ? s.activeBetCC : 0n;
    const safeMult = Math.max(1, liveMultiplier);
    const projected = (baseBet * BigInt(Math.round(safeMult * 100))) / 100n;
    cta = { kind: 'cashout-pending', label: `ÇEK · ${formatUsd(projected)}` };
  } else if (
    inRound &&
    !s.cashedOut &&
    autoTargetReached(s.autoCashoutInput, liveMultiplier)
  ) {
    // Auto-cashout target reached client-side; the server snapshot may take
    // up to ~500ms to confirm (snapshot poll + server tick window). Show the
    // *won* card immediately — server settle will overwrite with the canonical
    // multiplier on the next snapshot. This keeps the UI from getting stuck
    // on a pending state if the snapshot is slow OR if the round busts in the
    // same window and the bettor never gets a serverCashedOut update.
    const target = parseAutoTarget(s.autoCashoutInput)!;
    const projected = (s.activeBetCC * BigInt(Math.round(target * 100))) / 100n;
    const net = projected - s.activeBetCC;
    cta = {
      kind: 'won',
      label: `${target.toFixed(2)}×`,
      sub: `+${formatUsd(net)}`,
    };
  } else if (isRunning && inRound && !s.cashedOut) {
    const baseBet = s.activeBetCC > 0n ? s.activeBetCC : 0n;
    // Live multiplier can momentarily be < 1 between polls; clamp to 1.00 so
    // the projected cashout never reads as $0.00 to a confused user.
    const safeMult = Math.max(1, liveMultiplier);
    const projected = (baseBet * BigInt(Math.round(safeMult * 100))) / 100n;
    cta = { kind: 'cashout', label: `ÇEK · ${formatUsd(projected)}` };
  } else if (inRound && s.cashedOut && s.cashedOutAt !== null) {
    cta = {
      kind: 'won',
      label: `${s.cashedOutAt.toFixed(2)}×`,
      sub: `+${formatUsd(s.payoutCC - s.activeBetCC)}`,
    };
  } else if (isCrashed && inRound && !s.cashedOut) {
    cta = { kind: 'lost', label: 'PATLADI' };
  } else if (isBetting && inRound) {
    cta = { kind: 'cancel', label: 'İPTAL' };
  } else if (isRunning && !inRound) {
    cta = { kind: 'wait', label: 'ROUND OYNANIYOR' };
  } else if (isCrashed && !inRound) {
    cta = { kind: 'wait', label: 'ROUND BİTTİ' };
  } else {
    // betting + not in round
    const stake = s.mode === 'skin' ? s.selectedSkinValueCC : (parseBI(s.betInput) ?? 0n);
    if (s.mode === 'skin' && s.selectedSkinIds.length === 0) {
      cta = { kind: 'bet', disabled: true, label: 'SKİN SEÇ' };
    } else if (s.mode === 'cc' && stake < 10n) {
      cta = { kind: 'bet', disabled: true, label: 'EN AZ $0.10' };
    } else if (s.mode === 'cc' && stake > balance) {
      cta = { kind: 'bet', disabled: true, label: 'BAKİYE YETERSİZ' };
    } else {
      cta = { kind: 'bet', disabled: false, label: 'BAHİS YAP' };
    }
  }

  // Scale-pop on CTA kind transition (bet → cashout, etc.)
  const ctaRef = useRef<HTMLButtonElement | null>(null);
  const lastKindRef = useRef<string>(cta.kind);
  useEffect(() => {
    if (lastKindRef.current !== cta.kind) {
      lastKindRef.current = cta.kind;
      const el = ctaRef.current;
      if (el !== null) {
        el.style.animation = 'none'; void el.offsetWidth;
        el.style.animation = 'crash-cta-pop 280ms ease-out';
      }
    }
  }, [cta.kind]);

  const inputsDisabled = !isBetting || inRound || !signedIn;

  return (
    <div
      className="flex flex-col gap-[10px] px-5 py-4"
      style={{ background: '#13161c' }}
    >
      <div className="grid gap-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <BetInput
          value={s.betInput}
          onChange={(v) => {
            // USD format: rakam ve tek bir nokta (en fazla 2 ondalık)
            const raw = v.replace(/[^\d.]/g, '');
            const dotIdx = raw.indexOf('.');
            let next = raw;
            if (dotIdx !== -1) {
              const intPart = raw.slice(0, dotIdx).replace(/\./g, '');
              const fracPart = raw.slice(dotIdx + 1).replace(/\./g, '').slice(0, 2);
              next = `${intPart}.${fracPart}`;
            }
            onSlotChange(s.slot, { betInput: next });
          }}
          disabled={inputsDisabled}
          prefix="$"
          ariaLabel="Bahis miktarı"
        />
        <BetInput
          value={s.autoCashoutInput}
          onChange={(v) => onSlotChange(s.slot, { autoCashoutInput: v.replace(/[^\d.]/g, '') })}
          disabled={inputsDisabled}
          suffix="×"
          ariaLabel="Otomatik çekiş"
        />
      </div>

      <div className="grid gap-1" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        {QUICK.map((q) => (
          <QuickButton
            key={q.label}
            label={q.label}
            disabled={inputsDisabled}
            onClick={() => {
              const v = parseBI(s.betInput) ?? 0n;
              onSlotChange(s.slot, { betInput: centsToInput(q.op(v)) });
            }}
          />
        ))}
        <QuickButton
          label="MAX"
          disabled={inputsDisabled}
          onClick={() => {
            const MAX_BET_CENTS = 100_000n; // $1,000
            const cap = balance < MAX_BET_CENTS ? balance : MAX_BET_CENTS;
            onSlotChange(s.slot, { betInput: centsToInput(cap) });
          }}
        />
      </div>

      {/* CTA */}
      {cta.kind === 'signin' ? (
        <Link
          href="/sign-in"
          className="grid h-[56px] place-items-center rounded-[12px] text-[14px] font-black uppercase"
          style={{
            background: '#10b981',
            color: '#06241b',
            letterSpacing: '0.12em',
            textDecoration: 'none',
          }}
        >
          Giriş yap
        </Link>
      ) : cta.kind === 'cashout' ? (
        <button
          ref={ctaRef}
          type="button"
          onClick={() => { sfxClick(); onCashout(s.slot); }}
          className="h-[56px] rounded-[12px] text-[16px] font-black uppercase"
          style={{
            background: '#fbbf24',
            color: '#3b2206',
            letterSpacing: '0.10em',
            border: 'none',
            cursor: 'pointer',
            animation: 'crash-cta-pulse 1.4s ease-in-out infinite',
            fontFamily: 'var(--font-outfit)',
          }}
        >
          {cta.label}
        </button>
      ) : cta.kind === 'cashout-pending' ? (
        <div
          className="grid h-[56px] place-items-center rounded-[12px] text-[16px] font-black uppercase"
          style={{
            background: '#d97706',
            color: '#fff7ed',
            letterSpacing: '0.10em',
            cursor: 'not-allowed',
            fontFamily: 'var(--font-outfit)',
            opacity: 0.85,
          }}
        >
          {cta.label}
        </div>
      ) : cta.kind === 'cancel' ? (
        <button
          ref={ctaRef}
          type="button"
          onClick={() => { sfxClick(); onCancelBet(s.slot); }}
          className="h-[56px] rounded-[12px] text-[16px] font-black uppercase"
          style={{
            background: '#dc2626',
            color: '#fff5f5',
            letterSpacing: '0.12em',
            border: 'none',
            cursor: 'pointer',
            fontFamily: 'var(--font-outfit)',
          }}
        >
          {cta.label}
        </button>
      ) : cta.kind === 'bet' ? (
        <button
          ref={ctaRef}
          type="button"
          disabled={cta.disabled}
          onClick={() => { sfxClick(); onPlaceBet(s.slot); }}
          className="h-[56px] rounded-[12px] text-[16px] font-black uppercase disabled:cursor-not-allowed"
          style={{
            background: cta.disabled ? '#1f242b' : '#10b981',
            color: cta.disabled ? 'rgba(255,255,255,0.36)' : '#06241b',
            letterSpacing: '0.12em',
            border: cta.disabled ? '1px solid rgba(255,255,255,0.08)' : 'none',
            cursor: cta.disabled ? 'not-allowed' : 'pointer',
            fontFamily: 'var(--font-outfit)',
          }}
        >
          {cta.label}
        </button>
      ) : cta.kind === 'won' ? (
        <div
          className="grid h-[56px] place-items-center rounded-[12px] text-center"
          style={{ background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.40)' }}
        >
          <div className="text-[14px] font-black uppercase tabular-nums" style={{ color: '#34d399', letterSpacing: '0.10em' }}>
            KAZANDIN · {cta.label}
          </div>
          <div className="text-[11px] font-bold tabular-nums" style={{ color: '#34d399' }}>
            {cta.sub}
          </div>
        </div>
      ) : cta.kind === 'lost' ? (
        <div
          className="grid h-[56px] place-items-center rounded-[12px]"
          style={{ background: 'rgba(244,63,94,0.12)', border: '1px solid rgba(244,63,94,0.32)' }}
        >
          <span className="text-[14px] font-black uppercase tabular-nums" style={{ color: '#f87171', letterSpacing: '0.10em' }}>
            {cta.label}
          </span>
        </div>
      ) : (
        <div
          className="grid h-[56px] place-items-center rounded-[12px]"
          style={{ background: '#1f242b', border: '1px solid rgba(255,255,255,0.06)' }}
        >
          <span className="text-[12px] font-black uppercase" style={{ color: 'rgba(255,255,255,0.4)', letterSpacing: '0.14em' }}>
            {cta.label}
          </span>
        </div>
      )}

      <style>{`
        @keyframes crash-cta-pop {
          0% { transform: scale(0.96); }
          60% { transform: scale(1.03); }
          100% { transform: scale(1); }
        }
        @keyframes crash-cta-pulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.015); }
        }
      `}</style>
    </div>
  );
}

function BetInput({
  value, onChange, disabled, prefix, suffix, ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
  prefix?: string;
  suffix?: string;
  ariaLabel: string;
}) {
  // Show the prefix/suffix glued to the value in a single centered input.
  // For UX simplicity, the prefix/suffix is part of the display string in placeholder/value,
  // but state stores the raw number only. We render the prefix/suffix as ::before/::after
  // using an inline span wrap pattern.
  return (
    <div
      className="relative h-[52px] rounded-[10px]"
      style={{
        background: '#0f1217',
        border: '1px solid rgba(255,255,255,0.08)',
      }}
    >
      <input
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        inputMode="decimal"
        className="size-full bg-transparent text-center text-[18px] font-extrabold tabular-nums outline-none disabled:opacity-60"
        style={{
          color: 'rgba(255,255,255,0.95)',
          letterSpacing: '-0.01em',
          padding: `0 ${suffix ? 18 : 14}px 0 ${prefix ? 18 : 14}px`,
          fontFamily: 'var(--font-outfit)',
        }}
      />
      {prefix && (
        <span
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] font-bold"
          style={{ color: 'rgba(255,255,255,0.36)' }}
          aria-hidden
        >
          {prefix}
        </span>
      )}
      {suffix && (
        <span
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[14px] font-bold"
          style={{ color: 'rgba(255,255,255,0.36)' }}
          aria-hidden
        >
          {suffix}
        </span>
      )}
    </div>
  );
}

function QuickButton({
  label, disabled, onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => { sfxClick(); onClick(); }}
      className="h-[26px] rounded-[6px] text-[11px] font-bold uppercase disabled:opacity-40"
      style={{
        background: '#1a1e24',
        border: '1px solid rgba(255,255,255,0.08)',
        color: 'rgba(255,255,255,0.65)',
        cursor: disabled ? 'not-allowed' : 'pointer',
        fontFamily: 'var(--font-outfit)',
      }}
    >
      {label}
    </button>
  );
}
