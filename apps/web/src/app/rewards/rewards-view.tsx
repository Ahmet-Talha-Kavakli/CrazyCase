'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Check, Lock } from 'lucide-react';
import { useWallet } from '@/lib/store';
import {
  DAILY_REWARDS_CC,
  PROMO_CODES,
  VIP_TIERS,
  nextTierFor,
  tierForWagered,
  useRewards,
} from '@/lib/rewards-store';
import { formatUsd } from '@/lib/format';

/* ─── Design tokens — single accent, flat surfaces ─────────────────────
 * Goal: Stake / CSGORoll-style — one neutral palette + one accent. No
 * multi-colour glows, no neon, no per-section borders. Borders are always
 * neutral white at low alpha. Accent only appears on the active state,
 * the primary CTA, and the current value being shown.
 */

const COL = {
  surface:   '#13161c',          // panel background
  surface2:  '#0f1217',          // nested panel / row
  border:    'rgba(255,255,255,0.06)',
  borderHi:  'rgba(255,255,255,0.12)',
  textHi:    'rgba(255,255,255,0.96)',
  text:      'rgba(255,255,255,0.78)',
  textLo:    'rgba(255,255,255,0.5)',
  textXLo:   'rgba(255,255,255,0.36)',
  accent:    '#10b981',          // single brand accent, used sparingly
  accentDim: 'rgba(16,185,129,0.18)',
} as const;

/* ─── helpers ────────────────────────────────────────────────────────── */

function msToHMS(ms: number): string {
  if (ms <= 0) return '00:00:00';
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function nextMidnightMs(): number {
  const d = new Date();
  d.setHours(24, 0, 0, 0);
  return d.getTime() - Date.now();
}

const VIP_IMG: readonly string[] = [
  '/scenes/vip-bronze.jpg',
  '/scenes/vip-silver.jpg',
  '/scenes/vip-gold.jpg',
  '/scenes/vip-platinum.jpg',
  '/scenes/vip-diamond.jpg',
  '/scenes/vip-sapphire.jpg',
  '/scenes/vip-ruby.jpg',
  '/scenes/vip-obsidian.jpg',
  '/scenes/vip-mythic.jpg',
  '/scenes/vip-crown.jpg',
];

/* ─── Section primitive ─────────────────────────────────────────────── */

function Panel({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <section
      className={`overflow-hidden rounded-2xl border ${className}`}
      style={{ borderColor: COL.border, background: COL.surface }}
    >
      {children}
    </section>
  );
}

function SectionTitle({ children, hint }: { children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="text-[22px] font-semibold leading-tight tracking-tight" style={{ color: COL.textHi }}>
        {children}
      </h2>
      {hint !== undefined && (
        <div className="text-[12px] font-medium" style={{ color: COL.textLo }}>
          {hint}
        </div>
      )}
    </div>
  );
}

/* ─── Hero with subtle image, NO glows ──────────────────────────────── */

function Hero({
  available,
  onClaim,
  streak,
}: {
  available: { index: number; rewardCC: bigint } | null;
  onClaim: () => void;
  streak: number;
}) {
  return (
    <section className="relative overflow-hidden rounded-2xl border" style={{
      borderColor: COL.border,
      background: COL.surface,
      minHeight: 280,
    }}>
      <Image
        src="/scenes/bonus-hero-banner.jpg"
        alt=""
        aria-hidden
        fill
        priority
        sizes="(max-width: 1280px) 100vw, 1280px"
        className="object-cover"
        style={{ opacity: 0.42, filter: 'saturate(0.85)' }}
      />
      {/* heavy left-side scrim for legibility, no coloured tints */}
      <div className="absolute inset-0" style={{
        background:
          'linear-gradient(90deg, rgba(19,22,28,0.96) 0%, rgba(19,22,28,0.85) 40%, rgba(19,22,28,0.6) 100%)',
      }} />

      <div className="relative z-10 flex h-full min-h-[280px] flex-col justify-between gap-8 px-8 py-9 sm:px-10 sm:py-10">
        <div>
          <div className="text-[11px] font-medium uppercase tracking-[0.14em]" style={{ color: COL.textXLo }}>
            Bonuslar ve Ödüller
          </div>
          <h1 className="mt-2 text-[44px] font-semibold leading-[1.05] tracking-tight sm:text-[52px]" style={{ color: COL.textHi }}>
            Ödüller
          </h1>
          <p className="mt-3 max-w-[540px] text-[14px] leading-relaxed" style={{ color: COL.text }}>
            Her gün sandığını aç, 7. günde $5.000 jackpot. Bahsinin bir kısmı rakeback olarak geri akar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {available !== null && (
            <button
              type="button"
              onClick={onClaim}
              className="inline-flex items-center gap-3 rounded-lg px-5 py-2.5 text-[14px] font-semibold transition-colors hover:brightness-110 active:scale-[0.98]"
              style={{ background: COL.accent, color: '#06241b' }}
            >
              {available.index === 6 ? 'Jackpot’u Aç' : 'Bugünkü Sandığı Aç'}
              <span className="rounded bg-black/15 px-2 py-0.5 text-[13px] tabular-nums">
                +{formatUsd(available.rewardCC)}
              </span>
            </button>
          )}
          <div className="flex items-center gap-2 text-[12px]" style={{ color: COL.textLo }}>
            <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: streak > 0 ? COL.accent : COL.textXLo }} />
            {streak > 0 ? `${streak} gün üst üste giriş yaptın` : 'Yeni seri başlasın'}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ─── Daily Login Strip — image cards, no neon ──────────────────────── */

function DailyStrip({ todayIndex, streak }: { todayIndex: number; streak: number }) {
  return (
    <Panel className="px-6 py-6 sm:px-7 sm:py-7">
      <SectionTitle
        hint={todayIndex < 0
          ? <>Sonraki sandık <span className="tabular-nums" style={{ color: COL.text }}>{msToHMS(nextMidnightMs())}</span></>
          : null}
      >
        Günlük Sandık
      </SectionTitle>

      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {DAILY_REWARDS_CC.map((reward, i) => {
          const claimed = i < streak;
          const isToday = i === todayIndex;
          const locked = !claimed && !isToday;
          const isJackpot = i === 6;
          return (
            <div
              key={i}
              className="relative overflow-hidden rounded-lg border transition-colors"
              style={{
                borderColor: isToday ? COL.accent : COL.border,
                background: COL.surface2,
                aspectRatio: '4 / 5',
              }}
            >
              <Image
                src={`/scenes/bonus-chest-${i + 1}.jpg`}
                alt=""
                aria-hidden
                fill
                sizes="(max-width: 640px) 50vw, 14vw"
                className="object-cover"
                style={{
                  opacity: claimed ? 0.35 : locked ? 0.45 : 0.78,
                  filter: locked || claimed ? 'grayscale(0.7)' : 'none',
                }}
              />
              <div className="absolute inset-0" style={{
                background: 'linear-gradient(180deg, rgba(15,18,23,0.3) 0%, rgba(15,18,23,0.92) 100%)',
              }} />

              <div className="absolute left-2.5 right-2.5 top-2.5 flex items-start justify-between">
                <span className="text-[10px] font-medium uppercase tracking-[0.1em]" style={{
                  color: isToday ? COL.accent : claimed ? COL.text : COL.textLo,
                }}>
                  Gün {i + 1}
                </span>
                {isJackpot && (
                  <span className="rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em]" style={{
                    border: `1px solid ${COL.borderHi}`,
                    color: COL.text,
                  }}>
                    Jackpot
                  </span>
                )}
              </div>

              {(claimed || locked) && (
                <div className="absolute inset-0 flex items-center justify-center">
                  {claimed
                    ? <Check className="h-6 w-6" style={{ color: COL.accent }} strokeWidth={2.5} />
                    : <Lock className="h-5 w-5" style={{ color: COL.textXLo }} />}
                </div>
              )}

              <div className="absolute inset-x-0 bottom-0 px-3 pb-3 pt-2">
                <div className="text-[18px] font-semibold tabular-nums leading-none" style={{
                  color: claimed ? COL.textLo : COL.textHi,
                  textDecoration: claimed ? 'line-through' : 'none',
                }}>
                  {formatUsd(reward)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

/* ─── VIP Rakeback — flat panel, tier image left, list right ────────── */

function VipPanel() {
  const wageredCC = useRewards((s) => s.lifetimeWageredCC);
  const pending = useRewards((s) => s.pendingRakebackCC);
  const claimRakeback = useRewards((s) => s.claimRakeback);
  const credit = useWallet((s) => s.credit);

  const wagered = useMemo(() => BigInt(wageredCC), [wageredCC]);
  const pendingBI = useMemo(() => BigInt(pending), [pending]);
  const currentTier = useMemo(() => tierForWagered(wagered), [wagered]);
  const nextTier = useMemo(() => nextTierFor(currentTier.level), [currentTier.level]);
  const progress = useMemo(() => {
    if (!nextTier) return 1;
    const span = Number(nextTier.thresholdCC - currentTier.thresholdCC);
    const done = Number(wagered - currentTier.thresholdCC);
    return Math.min(1, Math.max(0, done / span));
  }, [wagered, currentTier, nextTier]);

  const onClaim = () => {
    const got = claimRakeback();
    if (got > 0n) credit(got);
  };

  return (
    <Panel>
      <div className="grid gap-0 lg:grid-cols-[1fr_320px]">
        {/* LEFT — tier info & list */}
        <div className="flex flex-col gap-6 px-6 py-6 sm:px-7 sm:py-7">
          <div className="flex items-start gap-5">
            <div className="relative h-20 w-20 overflow-hidden rounded-lg border flex-shrink-0" style={{ borderColor: COL.border }}>
              <Image
                src={VIP_IMG[currentTier.level]!}
                alt=""
                aria-hidden
                fill
                sizes="80px"
                className="object-cover"
              />
            </div>
            <div className="flex flex-1 flex-col gap-1">
              <div className="text-[11px] font-medium uppercase tracking-[0.14em]" style={{ color: COL.textXLo }}>
                VIP Rakeback
              </div>
              <div className="flex items-baseline gap-2">
                <h2 className="text-[24px] font-semibold leading-none" style={{ color: COL.textHi }}>
                  {currentTier.name}
                </h2>
                <span className="text-[14px] font-medium tabular-nums" style={{ color: COL.accent }}>
                  %{currentTier.rakebackPct.toFixed(1)}
                </span>
              </div>
              <p className="text-[13px] leading-snug" style={{ color: COL.textLo }}>
                Her bahsinin %{currentTier.rakebackPct.toFixed(1)}'i otomatik olarak rakeback olarak birikiyor.
              </p>
            </div>
          </div>

          {/* Progress to next */}
          {nextTier !== null && (
            <div className="flex flex-col gap-2">
              <div className="flex justify-between text-[12px]">
                <span style={{ color: COL.textLo }}>
                  Sıradaki: <span style={{ color: COL.text }}>{nextTier.name}</span> · %{nextTier.rakebackPct.toFixed(1)}
                </span>
                <span className="font-medium tabular-nums" style={{ color: COL.text }}>
                  {formatUsd(wagered - currentTier.thresholdCC)} / {formatUsd(nextTier.thresholdCC - currentTier.thresholdCC)}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full" style={{ background: 'rgba(255,255,255,0.05)' }}>
                <div className="h-full rounded-full transition-[width] duration-500" style={{
                  width: `${progress * 100}%`,
                  background: COL.accent,
                }} />
              </div>
            </div>
          )}

          {/* Tier list — vertical compact rows */}
          <div className="grid grid-cols-1 gap-0.5 rounded-lg border" style={{ borderColor: COL.border }}>
            {VIP_TIERS.map((t, idx) => {
              const passed = t.level <= currentTier.level;
              const isCurrent = t.level === currentTier.level;
              return (
                <div
                  key={t.level}
                  className="flex items-center gap-3 px-3 py-2"
                  style={{
                    background: isCurrent ? COL.accentDim : 'transparent',
                    opacity: passed ? 1 : 0.5,
                  }}
                >
                  <div className="relative h-7 w-7 overflow-hidden rounded">
                    <Image
                      src={VIP_IMG[idx]!}
                      alt=""
                      aria-hidden
                      fill
                      sizes="28px"
                      className="object-cover"
                      style={{ filter: passed ? 'none' : 'grayscale(0.85) brightness(0.7)' }}
                    />
                  </div>
                  <span className="flex-1 text-[13px] font-medium" style={{
                    color: isCurrent ? COL.textHi : passed ? COL.text : COL.textLo,
                  }}>
                    {t.name}
                  </span>
                  <span className="text-[12px] tabular-nums" style={{ color: COL.textLo }}>
                    {formatUsd(t.thresholdCC)}+
                  </span>
                  <span className="w-12 text-right text-[12px] font-medium tabular-nums" style={{
                    color: isCurrent ? COL.accent : passed ? COL.text : COL.textLo,
                  }}>
                    %{t.rakebackPct.toFixed(1)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT — pending rakeback */}
        <div className="flex flex-col justify-between gap-5 border-t px-6 py-6 sm:px-7 sm:py-7 lg:border-l lg:border-t-0" style={{ borderColor: COL.border }}>
          <div>
            <div className="text-[11px] font-medium uppercase tracking-[0.14em]" style={{ color: COL.textXLo }}>
              Birikmiş Rakeback
            </div>
            <div className="mt-2 text-[40px] font-semibold leading-none tabular-nums" style={{ color: COL.textHi }}>
              {formatUsd(pendingBI)}
            </div>
            <p className="mt-3 text-[12px] leading-snug" style={{ color: COL.textLo }}>
              İstediğin an cüzdana aktarabilirsin. Limit yok, bekleme yok.
            </p>
          </div>
          <button
            type="button"
            onClick={onClaim}
            disabled={pendingBI <= 0n}
            className="w-full rounded-lg px-4 py-2.5 text-[14px] font-semibold transition-colors hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            style={{ background: COL.accent, color: '#06241b' }}
          >
            Cüzdana Aktar
          </button>
        </div>
      </div>
    </Panel>
  );
}

/* ─── Promo Codes — flat input, list rows ───────────────────────────── */

function PromoPanel() {
  const redeem = useRewards((s) => s.redeemPromo);
  const redeemed = useRewards((s) => s.redeemedCodes);
  const credit = useWallet((s) => s.credit);
  const [code, setCode] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const result = redeem(code);
    if (result.ok) {
      credit(result.rewardCC);
      setFeedback({ tone: 'ok', text: `${result.label} — +${formatUsd(result.rewardCC)}` });
      setCode('');
    } else {
      setFeedback({ tone: 'err', text: result.reason });
    }
    setTimeout(() => setFeedback(null), 4000);
  };

  return (
    <Panel className="px-6 py-6 sm:px-7 sm:py-7">
      <SectionTitle>Promo Kod</SectionTitle>
      <p className="mt-2 text-[13px] leading-snug" style={{ color: COL.textLo }}>
        Streamer kodu veya kampanya kuponu varsa buraya yapıştır.
      </p>

      <form onSubmit={onSubmit} className="mt-5 flex items-stretch gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Kod gir"
          className="h-11 flex-1 rounded-lg border bg-transparent px-3.5 text-[14px] font-medium uppercase tracking-wide outline-none transition-colors placeholder:normal-case placeholder:tracking-normal focus:border-[rgba(255,255,255,0.2)]"
          style={{
            borderColor: COL.border,
            color: COL.textHi,
          }}
          maxLength={32}
        />
        <button
          type="submit"
          disabled={code.trim() === ''}
          className="rounded-lg px-5 text-[14px] font-semibold transition-colors hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          style={{ background: COL.accent, color: '#06241b' }}
        >
          Kullan
        </button>
      </form>

      {feedback !== null && (
        <div className="mt-3 rounded-md border px-3 py-2 text-[12px]" style={{
          borderColor: feedback.tone === 'ok' ? 'rgba(16,185,129,0.4)' : 'rgba(244,63,94,0.4)',
          background: feedback.tone === 'ok' ? 'rgba(16,185,129,0.08)' : 'rgba(244,63,94,0.08)',
          color: feedback.tone === 'ok' ? '#34d399' : '#fb7185',
        }}>
          {feedback.text}
        </div>
      )}

      <div className="mt-6">
        <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.12em]" style={{ color: COL.textXLo }}>
          Aktif Kampanyalar
        </div>
        <div className="flex flex-col gap-1">
          {PROMO_CODES.map((p) => {
            const used = redeemed.includes(p.code);
            return (
              <button
                key={p.code}
                type="button"
                disabled={used}
                onClick={() => !used && setCode(p.code)}
                className="flex items-center justify-between gap-3 rounded-md border px-3 py-2.5 text-left transition-colors hover:border-[rgba(255,255,255,0.16)] disabled:cursor-not-allowed disabled:opacity-50"
                style={{
                  borderColor: COL.border,
                  background: 'transparent',
                }}
              >
                <div className="flex flex-col">
                  <span className="text-[13px] font-semibold" style={{ color: used ? COL.textLo : COL.textHi }}>
                    {p.code}
                  </span>
                  {p.label !== undefined && (
                    <span className="text-[11px]" style={{ color: COL.textXLo }}>
                      {p.label}
                    </span>
                  )}
                </div>
                <span className="text-[13px] font-medium tabular-nums" style={{
                  color: used ? COL.textLo : COL.accent,
                }}>
                  {used ? 'Kullanıldı' : `+${formatUsd(p.rewardCC)}`}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </Panel>
  );
}

/* ─── Deposit bonuses teaser → links to /bonuses ────────────────────── */

function DepositBonusesTeaser() {
  return (
    <Link
      href="/bonuses"
      className="group relative flex items-center overflow-hidden rounded-2xl border transition-colors hover:border-[rgba(255,255,255,0.16)]"
      style={{ borderColor: COL.border, background: COL.surface, minHeight: 120 }}
    >
      <Image
        src="/scenes/reload-coins.jpg"
        alt=""
        aria-hidden
        fill
        sizes="(max-width: 1280px) 100vw, 1180px"
        className="object-cover"
        style={{ opacity: 0.28, filter: 'saturate(0.85)' }}
      />
      <div className="absolute inset-0" style={{
        background:
          'linear-gradient(90deg, rgba(19,22,28,0.96) 0%, rgba(19,22,28,0.78) 60%, rgba(19,22,28,0.5) 100%)',
      }} />

      <div className="relative z-10 flex flex-1 items-center justify-between gap-4 px-6 py-5 sm:px-7">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="text-[18px] font-semibold leading-tight" style={{ color: COL.textHi }}>
              Yatırım Bonusları
            </span>
            <span className="rounded-md border px-2 py-0.5 text-[10px] font-medium uppercase tracking-widest" style={{
              borderColor: COL.border,
              color: COL.textLo,
            }}>
              V2
            </span>
          </div>
          <span className="text-[13px]" style={{ color: COL.textLo }}>
            %100 ilk yatırım, haftalık reload, high roller paketleri.
          </span>
        </div>
        <span
          className="inline-flex items-center gap-1.5 text-[13px] font-medium transition-colors group-hover:text-white"
          style={{ color: COL.text }}
        >
          Detayları gör
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}

/* ─── Claim flash ───────────────────────────────────────────────────── */

function ClaimFlash({ amount, day, onDone }: { amount: bigint; day: number; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 2200);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="rounded-2xl border px-8 py-7 text-center" style={{
        borderColor: COL.border,
        background: COL.surface,
        animation: 'rewardsFlashPop 280ms cubic-bezier(0.34, 1.56, 0.64, 1)',
      }}>
        <div className="text-[11px] font-medium uppercase tracking-[0.16em]" style={{ color: COL.textLo }}>
          Gün {day} alındı
        </div>
        <div className="mt-2 text-[44px] font-semibold leading-none tabular-nums" style={{ color: COL.accent }}>
          +{formatUsd(amount)}
        </div>
      </div>
      <style jsx>{`
        @keyframes rewardsFlashPop {
          0%   { transform: scale(0.85); opacity: 0; }
          100% { transform: scale(1); opacity: 1; }
        }
      `}</style>
    </div>
  );
}

/* ─── Main view ──────────────────────────────────────────────────────── */

export function RewardsView() {
  const streak = useRewards((s) => s.dailyStreak);
  const slot = useRewards((s) => s.dailySlotAvailable);
  const claimDaily = useRewards((s) => s.claimDaily);
  const credit = useWallet((s) => s.credit);
  const initialise = useWallet((s) => s.initialiseIfNeeded);
  const [flash, setFlash] = useState<{ amount: bigint; day: number } | null>(null);
  const [, force] = useState(0);

  useEffect(() => {
    initialise();
    const t = setInterval(() => force((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [initialise]);

  const available = slot();
  const todayIndex = available?.index ?? -1;

  const onClaim = () => {
    const amount = claimDaily();
    if (amount !== null) {
      credit(amount);
      setFlash({ amount, day: (todayIndex < 0 ? 0 : todayIndex) + 1 });
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-4 px-4 pb-12 pt-4 sm:px-6">
      <Hero available={available} onClaim={onClaim} streak={streak} />
      <DailyStrip todayIndex={todayIndex} streak={streak} />
      <VipPanel />
      <PromoPanel />
      <DepositBonusesTeaser />
      {flash !== null && (
        <ClaimFlash amount={flash.amount} day={flash.day} onDone={() => setFlash(null)} />
      )}
    </div>
  );
}
