'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { ArrowRight, Check, Clock, Info, X } from 'lucide-react';
import { formatUsd } from '@/lib/format';

/* Design tokens — same flat dark palette as /rewards. */
const COL = {
  surface:   '#13161c',
  surface2:  '#0f1217',
  border:    'rgba(255,255,255,0.06)',
  borderHi:  'rgba(255,255,255,0.14)',
  textHi:    'rgba(255,255,255,0.96)',
  text:      'rgba(255,255,255,0.78)',
  textLo:    'rgba(255,255,255,0.5)',
  textXLo:   'rgba(255,255,255,0.36)',
  accent:    '#10b981',
  accentDim: 'rgba(16,185,129,0.18)',
} as const;

/* ─── Bonus dataset ──────────────────────────────────────────────────── */

interface Bonus {
  id: string;
  slug: string; // matches /scenes/{slug}.jpg
  title: string;
  /** Big tagline shown on the poster, e.g. "%100 + $5K" */
  headline: string;
  /** One-liner under the headline */
  tagline: string;
  /** Status tag on the poster: 'new', 'hot', 'limited' */
  tag?: 'Yeni' | 'Popüler' | 'Limitli' | null;
  /** Accent colour for the tag chip */
  tagColor?: string;
  /** Full ruleset shown when card expands */
  rules: {
    minDeposit: bigint;
    maxBonus: bigint;
    matchPct?: number;
    wagerX: number;
    durationDays: number;
    games: string;
    /** Bullet list of conditions */
    bullets: string[];
  };
}

const BONUSES: readonly Bonus[] = [
  {
    id: 'welcome',
    slug: 'bonus-welcome',
    title: 'Hoş Geldin Paketi',
    headline: '%100 + $5.000',
    tagline: 'İlk yatırımına 1:1 match, üstüne $5K’a kadar bonus',
    tag: 'Yeni',
    tagColor: '#10b981',
    rules: {
      minDeposit: 1000n,
      maxBonus: 500_000n,
      matchPct: 100,
      wagerX: 5,
      durationDays: 30,
      games: 'Crash, Mines, Tower, Plinko, Dice, Roulette (%100)',
      bullets: [
        'Sadece ilk yatırımda otomatik aktif olur, kod gerekmez.',
        'Bonus tutarı ana bakiyeden ayrı bir cepte tutulur.',
        'Çevirme şartı tamamlandığında bonus, ana cüzdana akar.',
        'Süresi 30 gün. Bu süre içinde çevirilmezse iptal edilir.',
      ],
    },
  },
  {
    id: 'reload',
    slug: 'bonus-reload',
    title: 'Haftalık Reload',
    headline: '%50 Reload',
    tagline: 'Her pazartesi sıfırlanan haftalık match bonus',
    tag: 'Popüler',
    tagColor: '#fbbf24',
    rules: {
      minDeposit: 5000n,
      maxBonus: 1_000_000n,
      matchPct: 50,
      wagerX: 8,
      durationDays: 7,
      games: 'Tüm casino oyunları (%100)',
      bullets: [
        'Her pazartesi 00:00\'da hak kazanma sayacı sıfırlanır.',
        'Haftada bir kere kullanılabilir, üst üste birikmez.',
        'Aynı anda Hoş Geldin paketi ile birlikte aktif olabilir.',
        '7 gün içinde çevirme şartı tamamlanmalıdır.',
      ],
    },
  },
  {
    id: 'highroller',
    slug: 'bonus-highroller',
    title: 'High Roller VIP',
    headline: '%25 + $50K',
    tagline: '$200 üzeri yatırımlar için yüksek tavanlı bonus',
    tag: 'Limitli',
    tagColor: '#a855f7',
    rules: {
      minDeposit: 20000n,
      maxBonus: 5_000_000n,
      matchPct: 25,
      wagerX: 3,
      durationDays: 14,
      games: 'Tüm oyunlar (%100), Case Opening (%50)',
      bullets: [
        'Sadece Gold tier ve üzeri VIP\'ler için.',
        'Düşük çevirme şartı (3×) — yüksek bakiye, hızlı serbest kalış.',
        'VIP yöneticisi ile birebir koordine edilir.',
        '14 gün çevirme süresi.',
      ],
    },
  },
  {
    id: 'cashback',
    slug: 'bonus-cashback',
    title: 'Haftalık Cashback',
    headline: '%15 İade',
    tagline: 'Net kaybının %15\'i her pazartesi geri',
    tag: null,
    rules: {
      minDeposit: 0n,
      maxBonus: 250_000n,
      wagerX: 1,
      durationDays: 3,
      games: 'Otomatik — tüm oyunlardaki kayıp baz alınır',
      bullets: [
        'Hafta içinde gerçekleşen net kaybın %15\'i hesaplanır.',
        'Pazartesi 09:00\'da cüzdanına direkt yatırılır.',
        'Çevirme şartı 1× (nazik), 3 gün içinde tüketilmelidir.',
        'VIP seviyene göre cashback oranı %5\'ten %20\'ye kadar çıkar.',
      ],
    },
  },
  {
    id: 'weekend',
    slug: 'bonus-weekend',
    title: 'Hafta Sonu Patlaması',
    headline: '%75 + Free Spin',
    tagline: 'Cuma 18:00 — Pazar 23:59 arasında geçerli',
    tag: 'Limitli',
    tagColor: '#ec4899',
    rules: {
      minDeposit: 2500n,
      maxBonus: 750_000n,
      matchPct: 75,
      wagerX: 10,
      durationDays: 7,
      games: 'Crash, Roulette, Coinflip (%100)',
      bullets: [
        'Sadece hafta sonu yapılan yatırımlar için geçerlidir.',
        'Yanında 5× free spin coupon eklenir (haftaya geçer).',
        'En yüksek çevirme şartı bu paketin (10×).',
        'Çevirme süresi 7 gün.',
      ],
    },
  },
  {
    id: 'freebet',
    slug: 'bonus-freebet',
    title: 'Risksiz İlk Bahis',
    headline: '$100 Risksiz',
    tagline: 'İlk bahsin kayıpsa, $100\'a kadar bonus iade',
    tag: null,
    rules: {
      minDeposit: 0n,
      maxBonus: 10_000n,
      wagerX: 1,
      durationDays: 7,
      games: 'Sadece Crash, Mines, Plinko (ilk bahis)',
      bullets: [
        'Hesabını açtıktan sonra ilk bahsin için geçerli.',
        'Bahsi kaybedersen tutar kadar (max $100) bonus bakiye iade edilir.',
        'Kazanırsan bonus tetiklenmez, kazancın seninle kalır.',
        '7 gün içinde tek bir bahis için kullanılabilir.',
      ],
    },
  },
];

/* ─── Components ─────────────────────────────────────────────────────── */

function Hero() {
  return (
    <section className="relative overflow-hidden rounded-2xl border" style={{
      borderColor: COL.border,
      background: COL.surface,
      minHeight: 220,
    }}>
      <Image
        src="/scenes/reload-coins.jpg"
        alt=""
        aria-hidden
        fill
        priority
        sizes="(max-width: 1280px) 100vw, 1180px"
        className="object-cover"
        style={{ opacity: 0.42, filter: 'saturate(0.85)' }}
      />
      <div className="absolute inset-0" style={{
        background:
          'linear-gradient(90deg, rgba(19,22,28,0.96) 0%, rgba(19,22,28,0.78) 50%, rgba(19,22,28,0.45) 100%)',
      }} />
      <div className="relative z-10 flex h-full min-h-[220px] flex-col justify-center gap-3 px-8 py-9 sm:px-10">
        <div className="text-[11px] font-medium uppercase tracking-[0.14em]" style={{ color: COL.textXLo }}>
          Promosyonlar · {BONUSES.length} aktif paket
        </div>
        <h1 className="text-[44px] font-semibold leading-[1.05] tracking-tight sm:text-[52px]" style={{ color: COL.textHi }}>
          Bonuslar
        </h1>
        <p className="max-w-[560px] text-[14px] leading-relaxed" style={{ color: COL.text }}>
          Match bonusları, cashback, risksiz bahis ve hafta sonu özelleri.
          Tıkla, kuralları gör, hak kazandığında otomatik aktif olsun.
        </p>
      </div>
    </section>
  );
}

function BonusCard({ bonus, onOpen }: { bonus: Bonus; onOpen: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(bonus.id)}
      className="group relative overflow-hidden rounded-2xl border text-left transition-colors hover:border-[rgba(255,255,255,0.16)]"
      style={{
        borderColor: COL.border,
        background: COL.surface2,
        aspectRatio: '4 / 3',
      }}
    >
      <Image
        src={`/scenes/${bonus.slug}.jpg`}
        alt=""
        aria-hidden
        fill
        sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
        className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
        style={{ opacity: 0.78 }}
      />
      <div className="absolute inset-0" style={{
        background:
          'linear-gradient(180deg, rgba(15,18,23,0.25) 0%, rgba(15,18,23,0.55) 55%, rgba(15,18,23,0.96) 100%)',
      }} />

      {/* Top-left tag */}
      {bonus.tag !== null && bonus.tag !== undefined && (
        <div className="absolute left-3 top-3">
          <span
            className="rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]"
            style={{
              background: bonus.tagColor !== undefined ? bonus.tagColor : COL.accent,
              color: '#06241b',
            }}
          >
            {bonus.tag}
          </span>
        </div>
      )}

      {/* Bottom content */}
      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-2 p-5 sm:p-6">
        <div className="text-[11px] font-medium uppercase tracking-[0.14em]" style={{ color: COL.textXLo }}>
          {bonus.title}
        </div>
        <div className="text-[28px] font-semibold leading-none tabular-nums sm:text-[32px]" style={{ color: COL.textHi }}>
          {bonus.headline}
        </div>
        <p className="line-clamp-2 text-[13px] leading-snug" style={{ color: COL.text }}>
          {bonus.tagline}
        </p>
        <div className="mt-2 inline-flex items-center gap-1.5 text-[12px] font-medium transition-colors group-hover:text-white" style={{ color: COL.text }}>
          Detayları gör
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </div>
      </div>
    </button>
  );
}

function BonusModal({ bonus, onClose }: { bonus: Bonus; onClose: () => void }) {
  // Lock scroll while open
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
        className="relative w-full max-w-[820px] overflow-hidden rounded-2xl border"
        style={{ borderColor: COL.borderHi, background: COL.surface, maxHeight: '90vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Banner image */}
        <div className="relative h-[200px] sm:h-[260px]">
          <Image
            src={`/scenes/${bonus.slug}.jpg`}
            alt=""
            aria-hidden
            fill
            sizes="(max-width: 820px) 100vw, 820px"
            className="object-cover"
          />
          <div className="absolute inset-0" style={{
            background: 'linear-gradient(180deg, rgba(19,22,28,0.25) 0%, rgba(19,22,28,0.92) 100%)',
          }} />

          <button
            type="button"
            onClick={onClose}
            className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors hover:border-white/30 hover:bg-white/10"
            style={{ borderColor: COL.borderHi, background: 'rgba(0,0,0,0.4)' }}
            aria-label="Kapat"
          >
            <X className="h-4 w-4" style={{ color: COL.textHi }} />
          </button>

          <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1.5 p-6 sm:p-7">
            {bonus.tag !== null && bonus.tag !== undefined && (
              <span
                className="w-fit rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]"
                style={{
                  background: bonus.tagColor !== undefined ? bonus.tagColor : COL.accent,
                  color: '#06241b',
                }}
              >
                {bonus.tag}
              </span>
            )}
            <div className="text-[11px] font-medium uppercase tracking-[0.14em]" style={{ color: COL.textLo }}>
              {bonus.title}
            </div>
            <div className="text-[36px] font-semibold leading-none tabular-nums sm:text-[44px]" style={{ color: COL.textHi }}>
              {bonus.headline}
            </div>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="max-h-[60vh] overflow-y-auto px-6 py-6 sm:px-7">
          <p className="text-[14px] leading-relaxed" style={{ color: COL.text }}>
            {bonus.tagline}
          </p>

          {/* Key stats grid */}
          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {bonus.rules.minDeposit > 0n && (
              <StatChip label="Min yatırım" value={formatUsd(bonus.rules.minDeposit)} />
            )}
            <StatChip label="Maks bonus" value={formatUsd(bonus.rules.maxBonus)} />
            <StatChip label="Çevirme" value={`${bonus.rules.wagerX}× bonus`} />
            <StatChip label="Süre" value={`${bonus.rules.durationDays} gün`} />
          </div>

          {/* Rules */}
          <div className="mt-6">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.14em]" style={{ color: COL.textLo }}>
              <Info className="h-3.5 w-3.5" />
              Kurallar
            </div>
            <ul className="flex flex-col gap-2">
              {bonus.rules.bullets.map((b, i) => (
                <li key={i} className="flex items-start gap-2.5 text-[13px] leading-relaxed" style={{ color: COL.text }}>
                  <Check className="mt-0.5 h-4 w-4 shrink-0" style={{ color: COL.accent }} strokeWidth={2.5} />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Games */}
          <div className="mt-6 rounded-lg border px-4 py-3" style={{
            borderColor: COL.border,
            background: COL.surface2,
          }}>
            <div className="mb-1 text-[10px] font-medium uppercase tracking-[0.14em]" style={{ color: COL.textXLo }}>
              Çevirmeye dahil oyunlar
            </div>
            <div className="text-[13px]" style={{ color: COL.text }}>
              {bonus.rules.games}
            </div>
          </div>

          {/* CTA */}
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-[12px]" style={{ color: COL.textLo }}>
              <Clock className="h-3.5 w-3.5" />
              Yatırım açıldığında bu paket otomatik aktif olur.
            </div>
            <button
              type="button"
              disabled
              className="rounded-lg border px-5 py-2.5 text-[14px] font-semibold transition-colors disabled:cursor-not-allowed"
              style={{
                borderColor: COL.border,
                background: 'transparent',
                color: COL.textLo,
              }}
            >
              Yakında aktif
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border px-3 py-2.5" style={{
      borderColor: COL.border,
      background: COL.surface2,
    }}>
      <div className="text-[10px] font-medium uppercase tracking-[0.14em]" style={{ color: COL.textXLo }}>
        {label}
      </div>
      <div className="mt-0.5 text-[14px] font-medium tabular-nums" style={{ color: COL.textHi }}>
        {value}
      </div>
    </div>
  );
}

/* ─── Main view ──────────────────────────────────────────────────────── */

export function BonusesView() {
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = BONUSES.find((b) => b.id === activeId) ?? null;

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-4 px-4 pb-12 pt-4 sm:px-6">
      <Hero />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {BONUSES.map((b) => (
          <BonusCard key={b.id} bonus={b} onOpen={setActiveId} />
        ))}
      </div>

      {active !== null && (
        <BonusModal bonus={active} onClose={() => setActiveId(null)} />
      )}
    </div>
  );
}
