'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Check, ChevronDown } from 'lucide-react';
import { useWallet } from '@/lib/store';
import {
  VIP_TIERS,
  nextTierFor,
  tierForWagered,
  useRewards,
  type VipTier,
} from '@/lib/rewards-store';
import { formatUsd } from '@/lib/format';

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
} as const;

/** Maps a tier index 0..9 to its Fal.ai-generated gem render. */
const TIER_IMG: readonly string[] = [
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

/** Per-tier static perk list used in the detail panel. */
const TIER_PERKS: Record<number, string[]> = {
  0: ['%0.5 rakeback', 'Bronze profil rozeti'],
  1: ['%1.0 rakeback', 'Haftalık ücretsiz case (Silver tier)', 'Silver profil rozeti'],
  2: ['%1.5 rakeback', 'Tier-up skin drop', 'Gold profil rozeti + frame'],
  3: ['%2.5 rakeback', 'Haftalık ücretsiz Premium case', 'Platinum frame'],
  4: ['%4.0 rakeback', 'Tier-up rare skin drop', 'Diamond animated frame'],
  5: ['%5.5 rakeback', 'Haftalık 2× Premium case', 'Sapphire frame'],
  6: ['%7.0 rakeback', 'Tier-up legendary skin drop', 'Ruby frame'],
  7: ['%8.5 rakeback', 'Direkt kurucu iletişimi (Discord)', 'Obsidian frame', 'Erken oyun erişimi'],
  8: ['%10.0 rakeback', 'Sezona özel skin drop', 'Mythic animated frame', 'Concierge'],
  9: ['%12.0 rakeback', 'Capstone skin (sezon başına)', 'Crown frame', 'Concierge + Founder iletişimi'],
};

/* ─── Hero ───────────────────────────────────────────────────────────── */

function Hero() {
  return (
    <section className="relative overflow-hidden rounded-2xl border" style={{
      borderColor: COL.border, background: COL.surface, minHeight: 280,
    }}>
      <Image
        src="/scenes/vip-crown.jpg"
        alt=""
        aria-hidden
        fill
        priority
        sizes="(max-width: 1280px) 100vw, 1180px"
        className="object-cover"
        style={{ opacity: 0.55, objectPosition: 'right center' }}
      />
      <div className="absolute inset-0" style={{
        background: 'linear-gradient(90deg, rgba(19,22,28,0.97) 0%, rgba(19,22,28,0.75) 45%, rgba(19,22,28,0.15) 100%)',
      }} />
      <div className="relative z-10 flex h-full min-h-[280px] max-w-[640px] flex-col justify-center gap-3 px-8 py-10 sm:px-10">
        <div className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: COL.accent }}>
          VIP Club
        </div>
        <h1 className="text-[40px] font-semibold leading-[1.05] tracking-tight sm:text-[52px]" style={{ color: COL.textHi }}>
          Daha fazla oyna, daha fazla geri al.
        </h1>
        <p className="text-[14px] leading-relaxed" style={{ color: COL.text }}>
          10 seviye, %0.5&apos;ten %12&apos;ye otomatik rakeback. Kayıt gerekmez —
          her bahis lifetime ilerlemene sayılır.
        </p>
      </div>
    </section>
  );
}

/* ─── Personal stats ─────────────────────────────────────────────────── */

function PersonalStats() {
  const wageredCC = useRewards((s) => s.lifetimeWageredCC);
  const pending = useRewards((s) => s.pendingRakebackCC);
  const claimRakeback = useRewards((s) => s.claimRakeback);
  const credit = useWallet((s) => s.credit);

  const wagered = useMemo(() => BigInt(wageredCC), [wageredCC]);
  const pendingBI = useMemo(() => BigInt(pending), [pending]);
  const tier = useMemo(() => tierForWagered(wagered), [wagered]);
  const next = useMemo(() => nextTierFor(tier.level), [tier.level]);
  const progress = useMemo(() => {
    if (!next) return 1;
    const span = Number(next.thresholdCC - tier.thresholdCC);
    const done = Number(wagered - tier.thresholdCC);
    return Math.min(1, Math.max(0, done / span));
  }, [wagered, tier, next]);

  const onClaim = () => {
    const got = claimRakeback();
    if (got > 0n) credit(got);
  };

  return (
    <section className="rounded-2xl border px-5 py-5 sm:px-6 sm:py-6" style={{
      borderColor: COL.border, background: COL.surface,
    }}>
      <div className="grid items-center gap-5 sm:grid-cols-[96px_minmax(0,1fr)_220px]">
        {/* Current tier image */}
        <div className="relative aspect-square w-24 overflow-hidden rounded-xl border" style={{
          borderColor: COL.border,
        }}>
          <Image
            src={TIER_IMG[tier.level]!}
            alt=""
            aria-hidden
            fill
            sizes="96px"
            className="object-cover"
          />
        </div>

        {/* Tier name + progress */}
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
            Şu anki seviyen
          </div>
          <div className="mt-1 flex items-baseline gap-3">
            <h2 className="text-[24px] font-semibold leading-none" style={{ color: COL.textHi }}>
              {tier.name}
            </h2>
            <span className="rounded-md border px-2 py-0.5 text-[12px] font-medium tabular-nums" style={{
              borderColor: COL.border,
              background: COL.accentDim,
              color: COL.accent,
            }}>
              %{tier.rakebackPct.toFixed(1)} rakeback
            </span>
          </div>

          {next !== null ? (
            <div className="mt-4 flex flex-col gap-1.5">
              <div className="flex justify-between text-[12px]">
                <span style={{ color: COL.textLo }}>
                  Sıradaki: <span style={{ color: COL.text }}>{next.name}</span> · %{next.rakebackPct.toFixed(1)}
                </span>
                <span className="font-medium tabular-nums" style={{ color: COL.text }}>
                  {formatUsd(wagered - tier.thresholdCC)} / {formatUsd(next.thresholdCC - tier.thresholdCC)}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full" style={{ background: 'rgba(255,255,255,0.05)' }}>
                <div className="h-full rounded-full transition-[width] duration-500" style={{
                  width: `${progress * 100}%`,
                  background: COL.accent,
                }} />
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-md border px-3 py-2 text-[12px]" style={{
              borderColor: COL.border,
              background: COL.surface2,
              color: COL.textLo,
            }}>
              Maksimum seviyedesin. Sezon sonu Crown ödüllerini bekle.
            </div>
          )}
        </div>

        {/* Pending rakeback */}
        <div className="flex flex-col items-stretch gap-2 rounded-lg border px-4 py-3" style={{
          borderColor: COL.border, background: COL.surface2,
        }}>
          <div className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
            Birikmiş rakeback
          </div>
          <div className="text-[24px] font-semibold leading-none tabular-nums" style={{
            color: pendingBI > 0n ? COL.accent : COL.text,
          }}>
            {formatUsd(pendingBI)}
          </div>
          <button
            type="button"
            onClick={onClaim}
            disabled={pendingBI <= 0n}
            className="mt-1 h-9 rounded-md text-[12px] font-semibold transition-colors hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            style={{ background: COL.accent, color: '#06241b' }}
          >
            Cüzdana aktar
          </button>
        </div>
      </div>
    </section>
  );
}

/* ─── Tier showcase — 5×2 grid + detail panel ────────────────────────── */

function TierShowcase({ currentLevel }: { currentLevel: number }) {
  const [expanded, setExpanded] = useState<number | null>(null);
  const wageredCC = useRewards((s) => s.lifetimeWageredCC);
  const wagered = useMemo(() => BigInt(wageredCC), [wageredCC]);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[18px] font-semibold tracking-tight" style={{ color: COL.textHi }}>
          Seviyeler
        </h2>
        <span className="text-[12px]" style={{ color: COL.textLo }}>
          Bir karta tıkla, detayını gör
        </span>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {VIP_TIERS.map((t, i) => {
          const reached = i <= currentLevel;
          const isExpanded = i === expanded;
          const isCurrent = i === currentLevel;
          const perks = TIER_PERKS[i] ?? [];
          return (
            <div key={t.level} className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setExpanded(isExpanded ? null : i)}
                className="group relative overflow-hidden rounded-lg border transition-colors hover:border-white/30"
                style={{
                  borderColor: isExpanded ? COL.accent : isCurrent ? COL.accent : COL.border,
                  background: COL.surface,
                  aspectRatio: '4 / 5',
                }}
              >
                <Image
                  src={TIER_IMG[i]!}
                  alt=""
                  aria-hidden
                  fill
                  sizes="(max-width: 640px) 50vw, 18vw"
                  className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  style={{
                    opacity: reached ? 0.95 : 0.5,
                    filter: reached ? 'none' : 'grayscale(0.6)',
                  }}
                />
                <div className="absolute inset-0" style={{
                  background: 'linear-gradient(180deg, rgba(15,18,23,0.15) 50%, rgba(15,18,23,0.92) 100%)',
                }} />

                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-semibold" style={{ color: COL.textHi }}>
                      {t.name}
                    </div>
                    <div className="text-[11px] tabular-nums" style={{ color: COL.textLo }}>
                      %{t.rakebackPct.toFixed(1)}
                    </div>
                  </div>
                  {isCurrent && (
                    <span className="inline-flex h-2 w-2 shrink-0 rounded-full" style={{ background: COL.accent }} />
                  )}
                </div>

                {!reached && (
                  <div className="absolute inset-0 flex items-start justify-end p-2">
                    <span className="rounded-md border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-widest" style={{
                      background: 'rgba(0,0,0,0.55)',
                      borderColor: COL.border,
                      color: COL.textLo,
                    }}>
                      Kilitli
                    </span>
                  </div>
                )}
              </button>

              {/* Inline expanded info under the clicked card */}
              {isExpanded && (
                <div className="rounded-lg border px-3 py-2.5" style={{
                  borderColor: COL.border, background: COL.surface,
                }}>
                  <div className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
                    {formatUsd(t.thresholdCC)}+ lifetime wager
                  </div>
                  {!reached && wagered < t.thresholdCC && (
                    <div className="mt-0.5 text-[10px]" style={{ color: COL.textLo }}>
                      {formatUsd(t.thresholdCC - wagered)} kaldı
                    </div>
                  )}
                  <ul className="mt-2 flex flex-col gap-1">
                    {perks.map((p, j) => (
                      <li key={j} className="flex items-start gap-1.5 text-[11px] leading-snug" style={{ color: COL.text }}>
                        <Check className="mt-0.5 h-3 w-3 shrink-0" style={{ color: COL.accent }} strokeWidth={2.5} />
                        <span>{p}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ─── Benefits matrix — 5 category cards ─────────────────────────────── */

function BenefitsMatrix({ currentLevel }: { currentLevel: number }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[18px] font-semibold tracking-tight" style={{ color: COL.textHi }}>
        Avantajlar
      </h2>

      <div className="grid gap-3 sm:grid-cols-2">
        {/* Rakeback bar chart */}
        <div className="rounded-xl border px-5 py-5" style={{
          borderColor: COL.border, background: COL.surface,
        }}>
          <div className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
            Rakeback ölçeği
          </div>
          <h3 className="mt-1 text-[16px] font-semibold" style={{ color: COL.textHi }}>
            %0.5&apos;ten %12&apos;ye kadar
          </h3>
          <p className="mt-1 text-[12px]" style={{ color: COL.textLo }}>
            Her bahsinin bir kısmı otomatik geri akar.
          </p>
          <div className="mt-4 flex items-end gap-1.5">
            {VIP_TIERS.map((t, i) => {
              const h = 24 + t.rakebackPct * 6;
              const isCurrent = i === currentLevel;
              return (
                <div key={t.level} className="flex flex-1 flex-col items-center gap-1">
                  <div className="w-full rounded-sm transition-colors" style={{
                    height: `${h}px`,
                    background: isCurrent ? COL.accent : 'rgba(255,255,255,0.08)',
                  }} />
                  <span className="text-[9px] tabular-nums" style={{
                    color: isCurrent ? COL.accent : COL.textXLo,
                  }}>
                    {t.rakebackPct.toFixed(1)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Weekly case */}
        <div className="rounded-xl border px-5 py-5" style={{
          borderColor: COL.border, background: COL.surface,
        }}>
          <div className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
            Haftalık case
          </div>
          <h3 className="mt-1 text-[16px] font-semibold" style={{ color: COL.textHi }}>
            Silver&apos;dan itibaren ücretsiz
          </h3>
          <p className="mt-1 text-[12px]" style={{ color: COL.textLo }}>
            Tier yükseldikçe case değeri artar. Platinum+ haftada 2 case.
          </p>
          <ul className="mt-3 flex flex-col gap-1 text-[12px]" style={{ color: COL.text }}>
            <li className="flex items-center gap-2"><span className="inline-block h-1 w-1 rounded-full" style={{ background: COL.accent }} /> Silver, Gold: 1 case / hafta</li>
            <li className="flex items-center gap-2"><span className="inline-block h-1 w-1 rounded-full" style={{ background: COL.accent }} /> Platinum, Diamond: 2 case / hafta</li>
            <li className="flex items-center gap-2"><span className="inline-block h-1 w-1 rounded-full" style={{ background: COL.accent }} /> Sapphire+: 2 Premium case / hafta</li>
          </ul>
        </div>

        {/* Tier-up reward */}
        <div className="rounded-xl border px-5 py-5" style={{
          borderColor: COL.border, background: COL.surface,
        }}>
          <div className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
            Tier-up ödülü
          </div>
          <h3 className="mt-1 text-[16px] font-semibold" style={{ color: COL.textHi }}>
            Her tier&apos;a girdiğinde tek seferlik skin drop
          </h3>
          <p className="mt-1 text-[12px]" style={{ color: COL.textLo }}>
            Otomatik envantere düşer. Üst tier&apos;larda nadirlik artar.
          </p>
          <ul className="mt-3 flex flex-col gap-1 text-[12px]" style={{ color: COL.text }}>
            <li className="flex items-center gap-2"><span className="inline-block h-1 w-1 rounded-full" style={{ background: COL.accent }} /> Gold: Mid-tier skin (~$5)</li>
            <li className="flex items-center gap-2"><span className="inline-block h-1 w-1 rounded-full" style={{ background: COL.accent }} /> Diamond: Rare skin (~$30)</li>
            <li className="flex items-center gap-2"><span className="inline-block h-1 w-1 rounded-full" style={{ background: COL.accent }} /> Crown: Capstone knife/AWP (~$150)</li>
          </ul>
        </div>

        {/* Concierge */}
        <div className="rounded-xl border px-5 py-5" style={{
          borderColor: COL.border, background: COL.surface,
        }}>
          <div className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
            Concierge
          </div>
          <h3 className="mt-1 text-[16px] font-semibold" style={{ color: COL.textHi }}>
            Üst 3 tier için doğrudan iletişim
          </h3>
          <p className="mt-1 text-[12px]" style={{ color: COL.textLo }}>
            Obsidian, Mythic ve Crown için Discord üzerinden kurucu ekibe doğrudan ulaşabilirsin.
          </p>
          <ul className="mt-3 flex flex-col gap-1 text-[12px]" style={{ color: COL.text }}>
            <li className="flex items-center gap-2"><span className="inline-block h-1 w-1 rounded-full" style={{ background: COL.accent }} /> Erken oyun erişimi</li>
            <li className="flex items-center gap-2"><span className="inline-block h-1 w-1 rounded-full" style={{ background: COL.accent }} /> Özel bonus talepleri</li>
            <li className="flex items-center gap-2"><span className="inline-block h-1 w-1 rounded-full" style={{ background: COL.accent }} /> Capstone skin drop seçim hakkı</li>
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ─── How it works — 3 lines ─────────────────────────────────────────── */

function HowItWorks() {
  const steps = [
    { n: '1', title: 'Oyna.', body: 'Bahis attığın her dolar VIP ilerlemene sayılır. Hangi oyun olursa olsun.' },
    { n: '2', title: 'Otomatik yüksel.', body: 'Hesap açmak gerekmez. Lifetime wager threshold\'unu geçtiğin an tier aktif.' },
    { n: '3', title: 'Rakeback\'i topla.', body: 'Biriken rakeback\'i istediğin an cüzdana aktar. Limit yok, bekleme yok.' },
  ];
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[18px] font-semibold tracking-tight" style={{ color: COL.textHi }}>
        Nasıl çalışır
      </h2>
      <div className="grid gap-2 sm:grid-cols-3">
        {steps.map((s) => (
          <div key={s.n} className="rounded-xl border px-5 py-5" style={{
            borderColor: COL.border, background: COL.surface,
          }}>
            <div className="flex items-baseline gap-3">
              <span className="text-[24px] font-semibold tabular-nums" style={{ color: COL.accent }}>
                {s.n}
              </span>
              <h3 className="text-[15px] font-semibold" style={{ color: COL.textHi }}>
                {s.title}
              </h3>
            </div>
            <p className="mt-2 text-[13px] leading-relaxed" style={{ color: COL.text }}>
              {s.body}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ─── FAQ — 8 questions ──────────────────────────────────────────────── */

interface FaqItem { q: string; a: string }

const FAQ: readonly FaqItem[] = [
  { q: 'VIP Club\'a nasıl katılırım?', a: 'Otomatik — hesap açtığın anda Bronze\'sın. Ayrı kayıt yok, başvuru yok.' },
  { q: 'Rakeback nasıl çalışır?', a: 'Her bahsinin tier yüzdesi kadar kısmı otomatik birikir. /vip veya /rewards sayfasından her an cüzdana aktarabilirsin.' },
  { q: 'Tier ilerlemem geri sayılır mı?', a: 'Hayır. Lifetime wager üzerinden hesaplanır — kazandığın tier kalıcıdır. Bir kere Diamond olduysan Diamond kalırsın.' },
  { q: 'Tier-up skin drop\'u nereye gelir?', a: 'Yeni tier\'a girdiğin an envanterine otomatik düşer. Steam\'e çekmek istersen Steam linkin bağlı olmalı.' },
  { q: 'Skin bahisleri de wager\'a sayılır mı?', a: 'Evet. Skin envanterinden yaptığın bahisler de dolar karşılığı üzerinden lifetime wager\'a sayılır.' },
  { q: 'Concierge nedir?', a: 'Obsidian, Mythic ve Crown üyeleri için Discord üzerinden doğrudan kurucu ekiple iletişim hattı. Özel bonus, erken erişim, capstone skin seçimi gibi konular için.' },
  { q: 'VIP statümü kaybeder miyim?', a: 'Hayır. Lifetime wager hiç düşmez, kazanılan tier sezon sonu sıfırlanmaz.' },
  { q: 'Battle Pass\'tan farkı ne?', a: 'Battle Pass sezonlu (84 gün), VIP kalıcıdır. İkisi bağımsız — Battle Pass ödülleri ayrıdır, VIP rakeback ayrı akar.' },
];

function FaqList() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[18px] font-semibold tracking-tight" style={{ color: COL.textHi }}>
        Sıkça sorulanlar
      </h2>
      <div className="flex flex-col gap-1.5">
        {FAQ.map((item, i) => {
          const isOpen = open === i;
          return (
            <button
              key={i}
              type="button"
              onClick={() => setOpen(isOpen ? null : i)}
              className="rounded-lg border px-4 py-3 text-left transition-colors hover:border-white/30"
              style={{ borderColor: COL.border, background: COL.surface }}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-[14px] font-medium" style={{ color: COL.textHi }}>
                  {item.q}
                </span>
                <ChevronDown
                  className="h-4 w-4 shrink-0 transition-transform"
                  style={{
                    color: COL.textLo,
                    transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                  }}
                />
              </div>
              {isOpen && (
                <p className="mt-3 text-[13px] leading-relaxed" style={{ color: COL.text }}>
                  {item.a}
                </p>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/* ─── Footer CTA ─────────────────────────────────────────────────────── */

function FooterCta() {
  return (
    <section className="rounded-xl border px-6 py-5" style={{
      borderColor: COL.border, background: COL.surface,
    }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold" style={{ color: COL.textHi }}>
            Üst tier\'lar için iletişim
          </h3>
          <p className="mt-1 text-[12px]" style={{ color: COL.textLo }}>
            Obsidian\'dan itibaren Discord üzerinden ekibimizle birebir iletişim açılır.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/games"
            className="inline-flex items-center gap-1.5 rounded-md border px-4 py-2 text-[12px] font-semibold transition-colors hover:border-white/30"
            style={{ borderColor: COL.border, color: COL.text }}
          >
            Oyna
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ─── Main view ──────────────────────────────────────────────────────── */

export function VipView() {
  const wageredCC = useRewards((s) => s.lifetimeWageredCC);
  const initialise = useWallet((s) => s.initialiseIfNeeded);
  useEffect(() => { initialise(); }, [initialise]);

  const wagered = useMemo(() => BigInt(wageredCC), [wageredCC]);
  const currentTier = useMemo(() => tierForWagered(wagered), [wagered]);

  // suppress unused (kept for potential future use)
  void (null as VipTier | null);

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-5 px-4 pb-12 pt-4 sm:px-6">
      <Hero />
      <PersonalStats />
      <TierShowcase currentLevel={currentTier.level} />
      <BenefitsMatrix currentLevel={currentTier.level} />
      <HowItWorks />
      <FaqList />
      <FooterCta />
    </div>
  );
}
