'use client';

import Image from 'next/image';
import type { CoinflipSide } from '@crazycase/game-coinflip';
import { formatUsd, parseUsd } from '@/lib/format';
import { sfxClick } from './coinflip-audio';

interface Props {
  side: CoinflipSide;
  onChangeSide: (side: CoinflipSide) => void;
  betInput: string;
  onChangeBet: (v: string) => void;
  balanceCC: bigint;
  signedIn: boolean;
  onCreate: () => void;
  disabled: boolean;
}

const QUICK = [
  { label: '½',   op: (v: bigint) => v / 2n },
  { label: '2×',  op: (v: bigint) => v * 2n },
  { label: '5×',  op: (v: bigint) => v * 5n },
];

const MIN_BET_CC = 10n;
const MAX_BET_CC = 100_000n; // $1,000

function centsToInput(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const dollars = abs / 100n;
  const rem = abs % 100n;
  return `${negative ? '-' : ''}${dollars.toString()}.${rem.toString().padStart(2, '0')}`;
}

export function CreateForm({
  side, onChangeSide, betInput, onChangeBet, balanceCC, signedIn, onCreate, disabled,
}: Props) {
  const parsed = parseUsd(betInput);
  const bet = parsed ?? 0n;
  const insufficient = bet > balanceCC;
  const tooSmall = bet < MIN_BET_CC;
  const valid = !insufficient && !tooSmall;
  const canCreate = signedIn && valid && !disabled;

  let ctaLabel = 'Maç Oluştur';
  if (!signedIn) ctaLabel = 'Giriş Yap';
  else if (tooSmall) ctaLabel = 'En Az $0.10';
  else if (insufficient) ctaLabel = 'Bakiye Yetersiz';

  return (
    <section
      className="overflow-hidden rounded-2xl border"
      style={{ borderColor: 'rgba(255,255,255,0.06)', background: '#13161c' }}
    >
      <div className="border-b px-5 py-3" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
        <h2 className="text-[14px] font-bold uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.96)' }}>
          Yeni Maç
        </h2>
      </div>

      <div className="flex flex-col gap-4 px-5 py-4">
        {/* Side picker */}
        <div>
          <div className="mb-1.5 text-[10px] font-bold uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.4)' }}>
            Tarafını seç
          </div>
          <div className="grid grid-cols-2 gap-2">
            <SideButton
              side="T"
              active={side === 'T'}
              onClick={() => { sfxClick(); onChangeSide('T'); }}
            />
            <SideButton
              side="CT"
              active={side === 'CT'}
              onClick={() => { sfxClick(); onChangeSide('CT'); }}
            />
          </div>
        </div>

        {/* Bet input */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <div className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.4)' }}>
              Bahis
            </div>
            <div className="text-[10px] tabular-nums" style={{ color: 'rgba(255,255,255,0.5)' }}>
              Bakiye: <span className="font-semibold" style={{ color: 'rgba(255,255,255,0.85)' }}>{formatUsd(balanceCC)}</span>
            </div>
          </div>
          <div
            className="flex h-12 items-center rounded-lg border px-3"
            style={{ borderColor: 'rgba(255,255,255,0.08)', background: '#0f1217' }}
          >
            <span className="text-[16px] font-bold" style={{ color: '#10b981' }}>$</span>
            <input
              value={betInput}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^\d.]/g, '');
                const dotIdx = raw.indexOf('.');
                let next = raw;
                if (dotIdx !== -1) {
                  const intPart = raw.slice(0, dotIdx).replace(/\./g, '');
                  const fracPart = raw.slice(dotIdx + 1).replace(/\./g, '').slice(0, 2);
                  next = `${intPart}.${fracPart}`;
                }
                onChangeBet(next);
              }}
              inputMode="decimal"
              className="ml-2 h-full w-full bg-transparent text-[16px] font-bold tabular-nums outline-none"
              style={{ color: 'rgba(255,255,255,0.96)' }}
            />
          </div>

          <div className="mt-2 grid grid-cols-4 gap-1.5">
            {QUICK.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => {
                  sfxClick();
                  const v = parseUsd(betInput) ?? 0n;
                  onChangeBet(centsToInput(q.op(v)));
                }}
                className="h-8 rounded-md border text-[11px] font-bold transition-colors"
                style={{
                  borderColor: 'rgba(255,255,255,0.08)',
                  background: '#1a1e24',
                  color: 'rgba(255,255,255,0.65)',
                }}
              >
                {q.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                sfxClick();
                const cap = balanceCC < MAX_BET_CC ? balanceCC : MAX_BET_CC;
                onChangeBet(centsToInput(cap));
              }}
              className="h-8 rounded-md border text-[11px] font-bold transition-colors"
              style={{
                borderColor: 'rgba(255,255,255,0.08)',
                background: '#1a1e24',
                color: 'rgba(255,255,255,0.65)',
              }}
            >
              MAX
            </button>
          </div>
        </div>

        {/* CTA */}
        <button
          type="button"
          disabled={!canCreate}
          onClick={() => { sfxClick(); onCreate(); }}
          className="h-12 rounded-lg text-[13px] font-bold uppercase tracking-widest transition-colors disabled:cursor-not-allowed"
          style={{
            background: canCreate ? '#10b981' : '#1f242b',
            color: canCreate ? '#06241b' : 'rgba(255,255,255,0.36)',
            border: canCreate ? 'none' : '1px solid rgba(255,255,255,0.06)',
          }}
        >
          {ctaLabel}
        </button>

        <p className="text-center text-[10px]" style={{ color: 'rgba(255,255,255,0.36)' }}>
          %50/50 · Kazanan toplam potu alır · 5% house edge
        </p>
      </div>
    </section>
  );
}

function SideButton({ side, active, onClick }: { side: CoinflipSide; active: boolean; onClick: () => void }) {
  const isT = side === 'T';
  const coinSrc = isT ? '/scenes/coinflip-coin-t.png' : '/scenes/coinflip-coin-ct.png';
  const accent = isT ? '#fbbf24' : '#38bdf8';
  const accentRgb = isT ? '251,191,36' : '56,189,248';
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative flex items-center justify-center gap-2 overflow-hidden rounded-lg border-2 px-3 py-3 transition-all"
      style={{
        borderColor: active ? accent : 'rgba(255,255,255,0.08)',
        background: active
          ? `linear-gradient(135deg, rgba(${accentRgb},0.18) 0%, rgba(${accentRgb},0.04) 100%)`
          : '#0f1217',
        transform: active ? 'scale(1.02)' : undefined,
      }}
    >
      <div className="relative h-10 w-10 shrink-0">
        <Image src={coinSrc} alt="" aria-hidden fill sizes="40px" className="object-contain" />
      </div>
      <div className="text-left">
        <div className="text-[14px] font-bold" style={{ color: active ? accent : 'rgba(255,255,255,0.92)' }}>
          {side}
        </div>
        <div className="text-[10px] uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.4)' }}>
          {isT ? 'Turuncu' : 'Mavi'}
        </div>
      </div>
    </button>
  );
}
