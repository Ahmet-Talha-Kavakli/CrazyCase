'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { Check, Crown, Gift, Lock, X } from 'lucide-react';
import { useWallet } from '@/lib/store';
import {
  SEASON,
  TIERS,
  daysLeft,
  rewardSummary,
  useBattlePass,
  type Reward,
  type Tier,
} from '@/lib/battle-pass-store';

/* Flat tokens, consistent with /rewards & /bonuses. */
const COL = {
  surface:    '#13161c',
  surface2:   '#0f1217',
  border:     'rgba(255,255,255,0.06)',
  borderHi:   'rgba(255,255,255,0.14)',
  textHi:     'rgba(255,255,255,0.96)',
  text:       'rgba(255,255,255,0.78)',
  textLo:     'rgba(255,255,255,0.5)',
  textXLo:    'rgba(255,255,255,0.36)',
  accent:     '#10b981',
  accentDim:  'rgba(16,185,129,0.18)',
  premium:    '#fbbf24',
  premiumDim: 'rgba(251,191,36,0.18)',
} as const;

/** Map each reward kind to its dedicated Fal.ai-generated icon. */
function rewardImage(r: Reward): string {
  if (r.kind === 'cc')        return '/scenes/bp-reward-cc.jpg';
  if (r.kind === 'case_key')  return '/scenes/bp-reward-key.jpg';
  if (r.kind === 'free_spin') return '/scenes/bp-reward-spin.jpg';
  if (r.kind === 'real_skin') return r.label?.includes('Karambit') ? '/scenes/bp-tier-100.jpg'
                                  : r.label?.includes('Gloves')   ? '/scenes/bp-tier-75.jpg'
                                  : '/scenes/bp-tier-50.jpg';
  if (r.kind === 'badge')     return '/scenes/bp-reward-badge.jpg';
  return '/scenes/bp-reward-cc.jpg';
}

function chapterOf(level: number): number {
  return Math.floor((level - 1) / 10);
}

/* ─── Compact hero strip ─────────────────────────────────────────────── */

function HeroStrip({ premium, onBuyPremium }: { premium: boolean; onBuyPremium: () => void }) {
  return (
    <section className="relative overflow-hidden rounded-2xl border" style={{
      borderColor: COL.border, background: COL.surface, height: 140,
    }}>
      <Image
        src="/scenes/bp-phantom-hero.jpg"
        alt=""
        aria-hidden
        fill
        priority
        sizes="(max-width: 1280px) 100vw, 1180px"
        className="object-cover"
        style={{ opacity: 0.45 }}
      />
      <div className="absolute inset-0" style={{
        background: 'linear-gradient(90deg, rgba(19,22,28,0.95) 0%, rgba(19,22,28,0.6) 50%, rgba(19,22,28,0.4) 100%)',
      }} />
      <div className="relative z-10 flex h-full items-center justify-between gap-4 px-6 sm:px-8">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.accent }}>
            Sezon {SEASON.id} · {daysLeft()} gün kaldı
          </div>
          <h1 className="mt-1 truncate text-[32px] font-semibold leading-none tracking-tight sm:text-[40px]" style={{ color: COL.textHi }}>
            {SEASON.name}
          </h1>
        </div>
        {premium ? (
          <div className="inline-flex shrink-0 items-center gap-2 rounded-lg border px-4 py-2 text-[13px] font-medium" style={{
            borderColor: COL.premium, background: COL.premiumDim, color: COL.premium,
          }}>
            <Crown className="h-4 w-4" />
            Premium Aktif
          </div>
        ) : (
          <button
            type="button"
            onClick={onBuyPremium}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-[13px] font-semibold transition-colors hover:brightness-110 active:scale-[0.98]"
            style={{ background: COL.premium, color: '#0f172a' }}
          >
            <Crown className="h-4 w-4" />
            Premium · ${SEASON.premiumPriceUsd}
          </button>
        )}
      </div>
    </section>
  );
}

/* ─── Compact XP bar inline ──────────────────────────────────────────── */

function XpStrip() {
  const currentTier = useBattlePass((s) => s.currentTier);
  const tierProgress = useBattlePass((s) => s.tierProgress);
  const tier = currentTier();
  const { earned, total } = tierProgress();
  const pct = (earned / total) * 100;
  return (
    <div className="flex items-center gap-4 rounded-xl border px-5 py-3" style={{ borderColor: COL.border, background: COL.surface }}>
      <div className="flex items-center gap-3">
        <div className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
          Kademe
        </div>
        <div className="text-[18px] font-semibold leading-none tabular-nums" style={{ color: COL.textHi }}>
          {tier}<span className="text-[14px]" style={{ color: COL.textLo }}> / {SEASON.totalTiers}</span>
        </div>
      </div>
      <div className="relative h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: 'rgba(255,255,255,0.05)' }}>
        <div className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500" style={{
          width: `${pct}%`,
          background: `linear-gradient(90deg, ${COL.accent}, ${COL.premium})`,
        }} />
      </div>
      <div className="text-[12px] font-medium tabular-nums" style={{ color: COL.text }}>
        {earned.toLocaleString('tr-TR')} / {total.toLocaleString('tr-TR')} XP
      </div>
    </div>
  );
}

/* ─── Chapter tabs (kept minimal) ────────────────────────────────────── */

function ChapterTabs({ active, onSelect, currentTier }: {
  active: number; onSelect: (n: number) => void; currentTier: number;
}) {
  return (
    <div className="bp-chapter-tabs flex gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
      {Array.from({ length: 10 }).map((_, i) => {
        const start = i * 10 + 1;
        const end = start + 9;
        const isActive = i === active;
        const isCurrent = currentTier >= start && currentTier <= end;
        return (
          <button
            key={i}
            type="button"
            onClick={() => onSelect(i)}
            className="shrink-0 rounded-md border px-3 py-1.5 text-left transition-colors"
            style={{
              borderColor: isActive ? COL.accent : COL.border,
              background: isActive ? COL.accentDim : 'transparent',
            }}
          >
            <span className="text-[11px] font-medium tabular-nums" style={{
              color: isActive ? COL.accent : COL.text,
            }}>
              {start}–{end}
            </span>
            {isCurrent && <span className="ml-1 text-[10px]" style={{ color: COL.accent }}>●</span>}
          </button>
        );
      })}
      <style jsx>{`
        .bp-chapter-tabs::-webkit-scrollbar { display: none; }
      `}</style>
    </div>
  );
}

/* ─── Reward node — single tier's reward (free or premium) ──────────── */

function RewardNode({
  reward, kind, reachable, claimed,
  onClaim, onBuyPremium, premiumOwned,
}: {
  reward: Reward | null;
  kind: 'free' | 'premium';
  reachable: boolean;
  claimed: boolean;
  onClaim: () => void;
  onBuyPremium: () => void;
  premiumOwned: boolean;
}) {
  const isPremium = kind === 'premium';
  const tone = isPremium ? COL.premium : COL.accent;
  const size = 124;

  // Decide what happens when the entire card is clicked.
  // - Premium card while not owned → open premium modal
  // - Reachable + unclaimed → claim
  // - Anything else → no-op
  const cardClickable =
    reward !== null && reachable && !claimed && (isPremium && !premiumOwned ? true : true);
  const onCardClick = () => {
    if (reward === null) return;
    if (claimed || !reachable) return;
    if (isPremium && !premiumOwned) {
      onBuyPremium();
      return;
    }
    onClaim();
  };

  // Empty slot — same dimensions so the row keeps a strict grid alignment
  if (reward === null) {
    return (
      <div className="flex flex-col items-center" style={{ width: size }}>
        <div
          className="flex items-center justify-center rounded-xl border"
          style={{
            width: size,
            height: size,
            borderColor: COL.border,
            background: COL.surface2,
            opacity: 0.45,
          }}
        >
          <span className="text-[18px]" style={{ color: COL.textXLo }}>—</span>
        </div>
        <div className="mt-2 h-6" />
      </div>
    );
  }

  const summary = rewardSummary(reward);
  const needsPremium = isPremium && !premiumOwned;

  return (
    <div className="flex flex-col items-center" style={{ width: size }}>
      <div
        className={cardClickable ? 'group/card relative cursor-pointer overflow-hidden rounded-xl border transition-all hover:scale-[1.03]' : 'relative overflow-hidden rounded-xl border transition-all'}
        onClick={cardClickable ? onCardClick : undefined}
        role={cardClickable ? 'button' : undefined}
        tabIndex={cardClickable ? 0 : undefined}
        onKeyDown={cardClickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') onCardClick(); } : undefined}
        style={{
          width: size,
          height: size,
          borderColor: claimed ? COL.border : reachable ? `${tone}66` : COL.border,
          background: COL.surface,
          boxShadow: reachable && !claimed ? `0 0 0 1px ${tone}33 inset` : 'none',
        }}
      >
        <Image
          src={rewardImage(reward)}
          alt=""
          aria-hidden
          fill
          sizes={`${size}px`}
          className="object-cover"
          style={{
            opacity: reachable ? (claimed ? 0.45 : 1) : 0.35,
            filter: reachable && !claimed ? 'none' : 'grayscale(0.6) brightness(0.7)',
          }}
        />
        <div className="absolute inset-0" style={{
          background: 'linear-gradient(180deg, rgba(15,18,23,0.05) 50%, rgba(15,18,23,0.85) 100%)',
        }} />

        {claimed && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="flex h-9 w-9 items-center justify-center rounded-full" style={{
              background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(4px)',
            }}>
              <Check className="h-5 w-5" style={{ color: COL.accent }} strokeWidth={2.5} />
            </div>
          </div>
        )}
        {!reachable && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="flex h-9 w-9 items-center justify-center rounded-full" style={{
              background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(4px)',
            }}>
              <Lock className="h-4 w-4" style={{ color: COL.textLo }} />
            </div>
          </div>
        )}
        {needsPremium && reachable && !claimed && (
          <div className="absolute inset-0 flex items-center justify-center transition-opacity group-hover/card:opacity-100" style={{
            background: 'rgba(0,0,0,0.4)',
            opacity: 0.7,
          }}>
            <div className="flex h-9 w-9 items-center justify-center rounded-full" style={{
              background: COL.premium,
            }}>
              <Crown className="h-4 w-4" style={{ color: '#0f172a' }} strokeWidth={2.5} />
            </div>
          </div>
        )}

        <div className="absolute inset-x-1.5 bottom-1.5">
          <div className="rounded-md px-1.5 py-0.5 text-center text-[11px] font-semibold tabular-nums backdrop-blur-md" style={{
            background: 'rgba(0,0,0,0.55)',
            color: claimed ? COL.textLo : reachable ? COL.textHi : COL.textLo,
            textDecoration: claimed ? 'line-through' : 'none',
          }}>
            {summary.value}
          </div>
        </div>

        {isPremium && (
          <div className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-md" style={{
            background: COL.premium,
          }}>
            <Crown className="h-3 w-3" style={{ color: '#0f172a' }} strokeWidth={2.5} />
          </div>
        )}
      </div>

      {/* Action row — fixed height to keep all rows aligned */}
      <div className="mt-2 flex h-6 items-center justify-center">
        {claimed ? (
          <span className="text-[10px] font-medium uppercase tracking-widest" style={{ color: COL.textLo }}>
            Alındı
          </span>
        ) : !reachable ? null : needsPremium ? (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onBuyPremium(); }}
            className="rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest transition-colors"
            style={{ borderColor: `${COL.premium}55`, background: COL.premiumDim, color: COL.premium }}
          >
            Premium
          </button>
        ) : (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onClaim(); }}
            className="rounded-md px-3 py-0.5 text-[11px] font-bold uppercase tracking-widest transition-colors hover:brightness-110"
            style={{ background: tone, color: '#0f172a' }}
          >
            Al
          </button>
        )}
      </div>
    </div>
  );
}

/* ─── Tier path — Fortnite-style horizontal track ───────────────────── */

function TierPath({
  tiers, currentTier, premium, claimedFree, claimedPremium,
  onClaimFree, onClaimPremium, onBuyPremium,
}: {
  tiers: readonly Tier[];
  currentTier: number;
  premium: boolean;
  claimedFree: number[];
  claimedPremium: number[];
  onClaimFree: (level: number) => void;
  onClaimPremium: (level: number) => void;
  onBuyPremium: () => void;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border" style={{
      borderColor: COL.border,
      background: 'linear-gradient(180deg, rgba(15,18,23,0.55) 0%, rgba(11,13,16,0.55) 100%)',
    }}>
      {/* Horizontal track band — gives all tier columns one continuous backdrop */}
      <div
        className="bp-track flex items-stretch gap-2 overflow-x-auto px-4 py-5"
        style={{ scrollbarWidth: 'none', scrollBehavior: 'smooth' }}
      >
        {tiers.map((tier) => {
          const reachable = currentTier >= tier.level;
          const isMilestone = tier.milestone === true;
          return (
            <div
              key={tier.level}
              className="relative flex shrink-0 flex-col items-center gap-2"
              style={{ width: 124 }}
            >
              {/* Tier number header */}
              <div
                className="flex h-7 w-full items-center justify-center rounded-md border px-2.5"
                style={{
                  borderColor: isMilestone ? COL.premium : reachable ? COL.accent : COL.border,
                  background: isMilestone ? COL.premiumDim : reachable ? COL.accentDim : COL.surface,
                }}
              >
                <div className="text-[10px] font-semibold uppercase tracking-widest" style={{
                  color: isMilestone ? COL.premium : reachable ? COL.accent : COL.textLo,
                }}>
                  Kademe {tier.level}{isMilestone && ' ★'}
                </div>
              </div>

              {/* Free row */}
              <RewardNode
                reward={tier.free}
                kind="free"
                reachable={reachable}
                claimed={claimedFree.includes(tier.level)}
                onClaim={() => onClaimFree(tier.level)}
                onBuyPremium={onBuyPremium}
                premiumOwned={premium}
              />

              {/* Vertical connector between rows */}
              <div className="h-2 w-px" style={{
                background: reachable ? COL.borderHi : COL.border,
              }} />

              {/* Premium row */}
              <RewardNode
                reward={tier.premium}
                kind="premium"
                reachable={reachable}
                claimed={claimedPremium.includes(tier.level)}
                onClaim={() => onClaimPremium(tier.level)}
                onBuyPremium={onBuyPremium}
                premiumOwned={premium}
              />
            </div>
          );
        })}
      </div>

      <style jsx>{`
        .bp-track::-webkit-scrollbar { display: none; }
        .bp-track { -ms-overflow-style: none; }
      `}</style>
    </div>
  );
}

/* ─── Premium modal ──────────────────────────────────────────────────── */

function PremiumModal({ onClose, onConfirm }: { onClose: () => void; onConfirm: () => void }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 px-4 py-6 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[560px] overflow-hidden rounded-2xl border"
        style={{ borderColor: COL.borderHi, background: COL.surface }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative h-[200px]">
          <Image src="/scenes/bp-tier-100.jpg" alt="" aria-hidden fill sizes="560px" className="object-cover" />
          <div className="absolute inset-0" style={{
            background: 'linear-gradient(180deg, rgba(19,22,28,0.3) 0%, rgba(19,22,28,0.92) 100%)',
          }} />
          <button
            type="button"
            onClick={onClose}
            className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full border"
            style={{ borderColor: COL.borderHi, background: 'rgba(0,0,0,0.4)' }}
            aria-label="Kapat"
          >
            <X className="h-4 w-4" style={{ color: COL.textHi }} />
          </button>
          <div className="absolute inset-x-0 bottom-0 p-6">
            <div className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: COL.premium }}>
              Premium Pass · Sezon {SEASON.id}
            </div>
            <div className="text-[28px] font-semibold leading-tight" style={{ color: COL.textHi }}>
              {SEASON.name}
            </div>
          </div>
        </div>
        <div className="px-6 py-6 sm:px-7">
          <ul className="flex flex-col gap-2">
            {[
              'Her 100 tier için ödül — toplam ~$50 değerinde bakiye + free spin + case keys',
              '3 adet sezon-özel CS2 skini (Tier 50, 75, 100)',
              'Tier 100 capstone: Phantom Karambit knife — sadece bu sezon',
              'Premium-only sezon profil rozeti',
            ].map((b, i) => (
              <li key={i} className="flex items-start gap-2.5 text-[13px] leading-relaxed" style={{ color: COL.text }}>
                <Check className="mt-0.5 h-4 w-4 shrink-0" style={{ color: COL.premium }} strokeWidth={2.5} />
                <span>{b}</span>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex items-center justify-between gap-3 rounded-lg border px-4 py-3" style={{
            borderColor: COL.border, background: COL.surface2,
          }}>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
                Tek seferlik ödeme
              </div>
              <div className="text-[28px] font-semibold leading-none tabular-nums" style={{ color: COL.textHi }}>
                ${SEASON.premiumPriceUsd}
              </div>
            </div>
            <button
              type="button"
              onClick={onConfirm}
              className="rounded-lg px-5 py-2.5 text-[14px] font-semibold transition-colors hover:brightness-110 active:scale-[0.98]"
              style={{ background: COL.premium, color: '#0f172a' }}
            >
              Premium&apos;u Aç
            </button>
          </div>
          <p className="mt-3 text-[11px] leading-snug" style={{ color: COL.textXLo }}>
            V1&apos;de ödeme entegrasyonu yok — premium pass test amaçlı anında aktif olur. V2 ödeme açıldığında bu buton kart/kripto akışına bağlanır.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ─── Claim flash ────────────────────────────────────────────────────── */

function ClaimFlash({ reward, kind, onDone }: { reward: Reward; kind: 'free' | 'premium'; onDone: () => void }) {
  // Stabilise onDone — page re-renders (timers) would otherwise reset the timeout.
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; }, [onDone]);
  useEffect(() => {
    const t = setTimeout(() => onDoneRef.current(), 2200);
    return () => clearTimeout(t);
  }, []);
  const tone = kind === 'premium' ? COL.premium : COL.accent;
  const summary = rewardSummary(reward);
  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="rounded-2xl border px-8 py-7 text-center" style={{
        borderColor: COL.border, background: COL.surface,
        animation: 'bpFlashPop 280ms cubic-bezier(0.34,1.56,0.64,1)',
      }}>
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full" style={{
          background: `${tone}22`, color: tone,
        }}>
          <Gift className="h-6 w-6" />
        </div>
        <div className="mt-3 text-[11px] font-semibold uppercase tracking-widest" style={{ color: COL.textLo }}>
          Ödül alındı
        </div>
        <div className="mt-1 text-[32px] font-semibold tabular-nums" style={{ color: tone }}>
          {summary.value}
        </div>
        <div className="text-[12px]" style={{ color: COL.textXLo }}>
          {summary.sub}
        </div>
      </div>
      <style jsx>{`
        @keyframes bpFlashPop {
          0%   { transform: scale(0.85); opacity: 0; }
          100% { transform: scale(1); opacity: 1; }
        }
      `}</style>
    </div>
  );
}

/* ─── Dev XP injector (test) ─────────────────────────────────────────── */

function DevXpInjector() {
  const addXp = useBattlePass((s) => s.addXp);
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[10px] font-medium uppercase tracking-widest" style={{ color: COL.textXLo }}>
        XP Ekle
      </span>
      {[5000, 25000, 100000].map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => addXp(n)}
          className="rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors hover:border-white/30"
          style={{ borderColor: COL.border, color: COL.text }}
        >
          +{n.toLocaleString('tr-TR')}
        </button>
      ))}
    </div>
  );
}

/* ─── Main view ──────────────────────────────────────────────────────── */

export function BattlePassView() {
  const premium = useBattlePass((s) => s.premium);
  const claimedFree = useBattlePass((s) => s.claimedFree);
  const claimedPremium = useBattlePass((s) => s.claimedPremium);
  const claimFree = useBattlePass((s) => s.claimFree);
  const claimPremium = useBattlePass((s) => s.claimPremium);
  const buyPremium = useBattlePass((s) => s.buyPremium);
  const currentTierFn = useBattlePass((s) => s.currentTier);
  const credit = useWallet((s) => s.credit);
  const initialise = useWallet((s) => s.initialiseIfNeeded);

  const [activeChapter, setActiveChapter] = useState(0);
  const [showPremium, setShowPremium] = useState(false);
  const [flash, setFlash] = useState<{ reward: Reward; kind: 'free' | 'premium' } | null>(null);

  useEffect(() => { initialise(); }, [initialise]);

  const currentTier = currentTierFn();

  useEffect(() => {
    setActiveChapter(chapterOf(currentTier));
  }, [currentTier]);

  const visibleTiers = useMemo(
    () => TIERS.slice(activeChapter * 10, activeChapter * 10 + 10),
    [activeChapter],
  );

  const handleClaimFree = (level: number) => {
    const r = claimFree(level);
    if (r === null) return;
    if (r.kind === 'cc') credit(BigInt(r.amount));
    setFlash({ reward: r, kind: 'free' });
  };
  const handleClaimPremium = (level: number) => {
    const r = claimPremium(level);
    if (r === null) return;
    if (r.kind === 'cc') credit(BigInt(r.amount));
    setFlash({ reward: r, kind: 'premium' });
  };

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-3 px-4 pb-12 pt-4 sm:px-6">
      <HeroStrip premium={premium} onBuyPremium={() => setShowPremium(true)} />
      <XpStrip />

      <div className="mt-2 flex items-center justify-between gap-3">
        <ChapterTabs active={activeChapter} onSelect={setActiveChapter} currentTier={currentTier} />
        <DevXpInjector />
      </div>

      {/* Row labels */}
      <div className="relative flex items-center justify-between text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: COL.accent }} />
            <span style={{ color: COL.accent }}>Ücretsiz</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: COL.premium }} />
            <span style={{ color: COL.premium }}>Premium</span>
          </div>
        </div>
      </div>

      <TierPath
        tiers={visibleTiers}
        currentTier={currentTier}
        premium={premium}
        claimedFree={claimedFree}
        claimedPremium={claimedPremium}
        onClaimFree={handleClaimFree}
        onClaimPremium={handleClaimPremium}
        onBuyPremium={() => setShowPremium(true)}
      />

      {!premium && (
        <div className="rounded-lg border px-4 py-3 text-[12px] leading-relaxed" style={{
          borderColor: COL.border, background: COL.surface, color: COL.textLo,
        }}>
          XP&apos;yi nereden topluyorsun? Her bahsinden otomatik wager XP&apos;si, günlük 3 görev (8.000 XP),
          haftalık 5 görev (40.000 XP). Premium pass aktif olduğunda +%20 XP boost.
        </div>
      )}

      {showPremium && (
        <PremiumModal
          onClose={() => setShowPremium(false)}
          onConfirm={() => { buyPremium(); setShowPremium(false); }}
        />
      )}
      {flash !== null && <ClaimFlash reward={flash.reward} kind={flash.kind} onDone={() => setFlash(null)} />}
    </div>
  );
}
