'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, Crown, Flame,
  ShieldCheck, Swords, Timer, Trophy, Zap,
} from 'lucide-react';
import { CaseArt } from './games/case-opening/case-art';
import { RARITY_GLOW_RGB } from './games/case-opening/rarity';
import type { SkinRarity } from '@/lib/case-opening';
import { formatUsd } from '@/lib/format';
import { CountUp, FloatingParticles, PulseRing, RevealStagger, ShineSweep, Shimmer, Tilt } from '@/components/fx';

export interface HomeCase {
  id: string;
  slug: string;
  name: string;
  priceCC: string;
  imageUrl: string;
  colorTheme: string | null;
  isOnSale: boolean;
  isFeatured: boolean;
  openCount: string;
  topItem: { name: string; imageUrl: string | null; rarity: SkinRarity } | null;
}

interface Props {
  featured: HomeCase[];
  hottest: HomeCase[];
  allCases: HomeCase[];
}

/**
 * Home — KeyDrop-style hero with rotating banners, champion countdown,
 * featured cases, live drops side rail, and a leaderboard preview. Every
 * section uses RevealStagger / Tilt / Shimmer / particles to feel alive.
 */
export function HomeView({ featured, hottest, allCases }: Props) {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-16 px-4 py-8 pb-24 sm:px-6 lg:px-8">
      <HeroRotator featured={featured} />
      <LiveStrip />
      <HotRightNow cases={hottest} />
      <CategoryGames />
      <FeaturedGrid cases={allCases} />
      <TrustBand />
    </div>
  );
}

/* ─────────── Hero rotator — 3 rotating banners + Champion countdown ─────────── */

function HeroRotator({ featured }: { featured: HomeCase[] }) {
  const [idx, setIdx] = useState(0);
  // Generated banner deck — combines synthetic event banner + top featured cases
  const slides = [
    {
      kind: 'champion' as const,
      title: 'Champion Drop',
      subtitle: 'Bu hafta $5,000+ değerinde knife dağıtıyoruz',
      cta: 'Bilet al',
      href: '/giveaways',
    },
    ...featured.slice(0, 3).map((c) => ({
      kind: 'case' as const,
      case: c,
      title: c.name,
      subtitle: `${formatUsd(BigInt(c.priceCC))} · ${c.topItem?.name ?? 'En iyi drop'}`,
      cta: 'Kasayı aç',
      href: `/games/case-opening/${c.slug}`,
    })),
  ];

  useEffect(() => {
    if (slides.length <= 1) return;
    const h = window.setInterval(() => setIdx((i) => (i + 1) % slides.length), 6_000);
    return () => window.clearInterval(h);
  }, [slides.length]);

  const slide = slides[idx]!;

  return (
    <section className="relative">
      <RevealStagger stagger={80}>
        <div
          className="relative overflow-hidden rounded-[24px] border"
          style={{
            background:
              'linear-gradient(135deg, color-mix(in srgb, var(--color-accent) 12%, var(--color-surface-primary)) 0%, var(--color-surface-primary) 60%, color-mix(in srgb, var(--color-accent) 6%, var(--color-surface-primary)) 100%)',
            borderColor: 'var(--color-separator)',
            minHeight: 360,
          }}
        >
          {/* Ambient backdrop */}
          <FloatingParticles count={26} color="rgba(34,197,94,0.30)" size={3} />
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 70% 80% at 20% 30%, color-mix(in srgb, var(--color-accent) 18%, transparent), transparent 60%), radial-gradient(ellipse 60% 70% at 90% 80%, rgba(0,122,255,0.10), transparent 60%)',
            }}
            aria-hidden
          />

          <div className="relative z-10 grid items-center gap-8 p-8 sm:p-12 md:grid-cols-[1.1fr_1fr]">
            {/* Copy */}
            <div className="flex flex-col gap-5">
              <span
                className="inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-[0.10em]"
                style={{
                  borderColor: 'var(--color-accent)',
                  color: 'var(--color-accent)',
                  background: 'color-mix(in srgb, var(--color-accent) 14%, transparent)',
                }}
              >
                <span className="relative inline-flex size-1.5">
                  <span
                    className="absolute inset-0 rounded-full"
                    style={{ background: 'var(--color-accent)' }}
                  />
                  <PulseRing color="var(--color-accent)" rings={2} maxScale={3} />
                </span>
                Canlı · 24 saat
              </span>

              <h1
                key={slide.title}
                className="text-[44px] font-extrabold leading-[1.02] tracking-[-0.025em] sm:text-[56px]"
                style={{
                  color: 'var(--color-label-primary)',
                  animation: 'cc-hero-text 520ms cubic-bezier(0.22,1,0.36,1)',
                }}
              >
                {slide.title}
              </h1>
              <p
                className="max-w-[480px] text-[15px] leading-relaxed"
                style={{ color: 'var(--color-label-secondary)' }}
              >
                {slide.subtitle}
              </p>

              <div className="mt-2 flex flex-wrap items-center gap-3">
                <Link
                  href={slide.href}
                  className="group inline-flex h-12 items-center gap-2 rounded-[14px] px-6 text-[14px] font-extrabold text-white shadow-[0_8px_22px_rgba(34,197,94,0.35)] transition-transform hover:scale-[1.03] active:scale-[0.98]"
                  style={{ background: 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)' }}
                >
                  <ShineSweep className="absolute inset-0 rounded-[14px]" interval={3500}>
                    {/* placeholder; shine sweep handles its own layer */}
                    <span className="invisible">x</span>
                  </ShineSweep>
                  <span className="relative z-10 flex items-center gap-2">
                    {slide.cta}
                    <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
                <Link
                  href="/provably-fair"
                  className="inline-flex h-12 items-center gap-2 rounded-[14px] border px-5 text-[13px] font-bold transition-colors hover:bg-[color:var(--color-surface-tertiary)]"
                  style={{
                    borderColor: 'var(--color-border-default)',
                    color: 'var(--color-label-secondary)',
                  }}
                >
                  <ShieldCheck size={14} /> Provably Fair
                </Link>
              </div>

              {/* Live counters */}
              <div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-3 text-[11px] uppercase tracking-[0.10em]"
                style={{ color: 'var(--color-label-tertiary)' }}>
                <StatChip label="Açılan kasa" value={1_287_491} pulse />
                <StatChip label="Şu an oynayan" value={4_182} />
                <StatChip label="Son 24h pot" value={392_481} prefix="$" />
              </div>
            </div>

            {/* Visual side — slide art.
                Tilt wrapper needs explicit dimensions; otherwise its inner
                `h-full w-full` collapses to 0 inside a flex item and the
                CaseArt/Champion visuals never render. */}
            <div className="relative flex items-center justify-center">
              <Tilt max={6} scale={1.04} className="h-[300px] w-full max-w-[480px]">
                {slide.kind === 'case' ? (
                  <CaseHeroArt cf={slide.case} />
                ) : (
                  <ChampionHeroArt />
                )}
              </Tilt>
            </div>
          </div>

          {/* Slide indicators */}
          {slides.length > 1 && (
            <div className="absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2">
              {slides.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setIdx(i)}
                  aria-label={`Slide ${i + 1}`}
                  className="h-1.5 rounded-full transition-all"
                  style={{
                    width: i === idx ? 22 : 6,
                    background: i === idx ? 'var(--color-accent)' : 'rgba(255,255,255,0.20)',
                  }}
                />
              ))}
            </div>
          )}

          {/* Prev/Next */}
          {slides.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => setIdx((i) => (i - 1 + slides.length) % slides.length)}
                aria-label="Önceki"
                className="absolute left-3 top-1/2 z-20 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border backdrop-blur-md transition-colors hover:bg-[color:var(--color-surface-tertiary)]"
                style={{
                  background: 'color-mix(in srgb, var(--color-surface-elevated) 60%, transparent)',
                  borderColor: 'var(--color-border-default)',
                  color: 'var(--color-label-secondary)',
                }}
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={() => setIdx((i) => (i + 1) % slides.length)}
                aria-label="Sonraki"
                className="absolute right-3 top-1/2 z-20 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border backdrop-blur-md transition-colors hover:bg-[color:var(--color-surface-tertiary)]"
                style={{
                  background: 'color-mix(in srgb, var(--color-surface-elevated) 60%, transparent)',
                  borderColor: 'var(--color-border-default)',
                  color: 'var(--color-label-secondary)',
                }}
              >
                <ChevronRight size={16} />
              </button>
            </>
          )}
        </div>
      </RevealStagger>

      <style jsx global>{`
        @keyframes cc-hero-text {
          0%   { opacity: 0; transform: translateY(12px); }
          100% { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </section>
  );
}

function StatChip({ label, value, prefix, pulse }: { label: string; value: number; prefix?: string; pulse?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="font-bold" style={{ color: 'var(--color-label-tertiary)' }}>{label}</span>
      <span className="flex items-center gap-1.5 text-[20px] font-extrabold normal-case tabular-nums tracking-tight"
        style={{ color: 'var(--color-label-primary)', letterSpacing: '-0.01em' }}>
        {pulse && (
          <span className="relative inline-flex size-2">
            <span className="absolute inset-0 rounded-full" style={{ background: 'var(--color-accent)' }} />
            <PulseRing color="var(--color-accent)" rings={1} maxScale={2.5} duration={1600} />
          </span>
        )}
        <CountUp value={value} prefix={prefix} />
      </span>
    </div>
  );
}

function CaseHeroArt({ cf }: { cf: HomeCase }) {
  const rgb = cf.topItem ? (RARITY_GLOW_RGB as Record<string, string>)[cf.topItem.rarity] ?? '120,120,120' : '120,120,120';
  return (
    <div className="relative flex h-full w-full items-center justify-center">
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(ellipse 70% 60% at 50% 45%, rgba(${rgb},0.40) 0%, transparent 70%)`,
        }}
        aria-hidden
      />
      <CaseArt
        imageUrl={cf.imageUrl}
        name={cf.name}
        colorTheme={cf.colorTheme}
        overlayImageUrl={cf.topItem?.imageUrl ?? null}
        overlayName={cf.topItem?.name ?? null}
        topRgb={rgb}
        overlayMaxHeight={150}
        overlayMaxWidthPct={70}
      />
    </div>
  );
}

function ChampionHeroArt() {
  return (
    <div className="relative flex h-full w-full items-center justify-center">
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 60% 50% at 50% 50%, rgba(250,204,21,0.45) 0%, transparent 70%)',
        }}
        aria-hidden
      />
      <div
        className="flex size-44 items-center justify-center rounded-full shadow-2xl"
        style={{
          background: 'linear-gradient(135deg, #facc15, #f59e0b 60%, #92400e)',
          boxShadow: '0 24px 60px rgba(250,204,21,0.50)',
          animation: 'cc-champion-spin 4s ease-in-out infinite',
        }}
      >
        <Trophy size={84} style={{ color: '#fff' }} />
      </div>
      {/* Orbiting sparkles */}
      {[0, 60, 120, 180, 240, 300].map((deg) => (
        <span
          key={deg}
          className="absolute left-1/2 top-1/2 size-2 rounded-full"
          style={{
            background: '#facc15',
            boxShadow: '0 0 8px #facc15',
            transform: `translate(-50%,-50%) rotate(${deg}deg) translateY(-120px)`,
            animation: `cc-orbit 6s linear ${deg * 16}ms infinite`,
          }}
        />
      ))}
      <style jsx>{`
        @keyframes cc-champion-spin {
          0%, 100% { transform: rotate(-6deg) scale(1); }
          50%      { transform: rotate(6deg)  scale(1.05); }
        }
        @keyframes cc-orbit {
          0%   { transform: translate(-50%,-50%) rotate(0deg) translateY(-120px); }
          100% { transform: translate(-50%,-50%) rotate(360deg) translateY(-120px); }
        }
      `}</style>
    </div>
  );
}

/* ─────────── Live drops sticky ticker ─────────── */

interface LiveDrop {
  id: string;
  playerId: string;
  username: string;
  gameType: string;
  outcomeLabel: string;
  netCC: string;
  timestamp: number;
}

function LiveStrip() {
  const [drops, setDrops] = useState<LiveDrop[]>([]);

  useEffect(() => {
    const run = async () => {
      try {
        const res = await fetch('/api/live-drops?limit=20', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { drops: LiveDrop[] };
        setDrops(data.drops);
      } catch { /* ignore */ }
    };
    void run();
    const h = window.setInterval(run, 4000);
    return () => window.clearInterval(h);
  }, []);

  if (drops.length === 0) return null;

  return (
    <section>
      <div
        className="relative overflow-hidden rounded-[14px] border"
        style={{
          background: 'var(--color-surface-primary)',
          borderColor: 'var(--color-border-default)',
        }}
      >
        <div
          className="absolute left-0 top-0 z-10 flex h-full items-center gap-2 px-4 text-[10px] font-bold uppercase tracking-[0.12em]"
          style={{
            background: 'linear-gradient(to right, var(--color-surface-primary) 70%, transparent)',
            color: 'var(--color-system-red)',
          }}
        >
          <span className="relative inline-flex size-2">
            <span className="absolute inset-0 rounded-full" style={{ background: 'var(--color-system-red)' }} />
            <PulseRing color="var(--color-system-red)" duration={1400} maxScale={2.5} />
          </span>
          Canlı Drops
        </div>
        <div className="flex items-center gap-3 py-3 pl-32 pr-4"
          style={{ animation: 'cc-ticker 60s linear infinite' }}>
          {[...drops, ...drops].map((d, i) => {
            const net = BigInt(d.netCC);
            return (
              <div key={`${d.id}-${i}`}
                className="flex shrink-0 items-center gap-2 rounded-full border px-3 py-1 text-[12px]"
                style={{
                  borderColor: 'var(--color-border-default)',
                  background: 'var(--color-surface-tertiary)',
                }}>
                <span className="size-5 rounded-full bg-gradient-to-br from-[color:var(--color-accent)] to-[#15803d]" />
                <span className="font-bold" style={{ color: 'var(--color-label-primary)' }}>{d.username}</span>
                <span style={{ color: 'var(--color-label-tertiary)' }}>·</span>
                <span className="uppercase tracking-[0.06em]" style={{ color: 'var(--color-label-tertiary)' }}>
                  {d.gameType.replace('-', ' ')}
                </span>
                <span style={{ color: 'var(--color-label-tertiary)' }}>·</span>
                <span className="font-extrabold tabular-nums"
                  style={{ color: net > 0n ? 'var(--color-accent)' : 'var(--color-loss)' }}>
                  {net > 0n ? '+' : ''}{formatUsd(net)}
                </span>
              </div>
            );
          })}
        </div>
        <style jsx>{`
          @keyframes cc-ticker {
            0%   { transform: translateX(0); }
            100% { transform: translateX(-50%); }
          }
        `}</style>
      </div>
    </section>
  );
}

/* ─────────── Hot Right Now — horizontal carousel ─────────── */

function HotRightNow({ cases }: { cases: HomeCase[] }) {
  return (
    <section>
      <header className="mb-5 flex items-end justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-[28px] font-extrabold tracking-[-0.02em]"
            style={{ color: 'var(--color-label-primary)' }}>
            <Flame size={22} style={{ color: '#f97316' }} />
            Şu An Sıcak
          </h2>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--color-label-tertiary)' }}>
            Bugün en çok açılan kasalar
          </p>
        </div>
        <Link href="/games/case-opening"
          className="group inline-flex items-center gap-1 text-[13px] font-bold"
          style={{ color: 'var(--color-accent)' }}>
          Tümünü gör
          <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
        </Link>
      </header>
      <RevealStagger stagger={50}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {cases.slice(0, 6).map((cf, i) => (
            <HotCaseCard key={cf.id} cf={cf} rank={i + 1} />
          ))}
        </div>
      </RevealStagger>
    </section>
  );
}

function HotCaseCard({ cf, rank }: { cf: HomeCase; rank: number }) {
  const rgb = cf.topItem ? (RARITY_GLOW_RGB as Record<string, string>)[cf.topItem.rarity] ?? '120,120,120' : '120,120,120';
  return (
    <Tilt max={6} scale={1.02}>
      <Link
        href={`/games/case-opening/${cf.slug}`}
        className="group relative flex flex-col overflow-hidden rounded-[14px] border transition-all"
        style={{
          background: 'var(--color-surface-primary)',
          borderColor: 'var(--color-border-default)',
        }}
      >
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(ellipse 70% 55% at 50% 35%, rgba(${rgb},0.22) 0%, transparent 65%)`,
          }}
          aria-hidden
        />

        {/* Rank chip */}
        <div className="absolute left-2 top-2 z-10 flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums"
          style={{
            background: rank <= 3 ? '#f97316' : 'rgba(0,0,0,0.5)',
            color: '#fff',
            backdropFilter: 'blur(6px)',
          }}>
          #{rank}
        </div>

        <div className="relative z-[1] flex h-[160px] items-center justify-center px-3 pt-6">
          <CaseArt
            imageUrl={cf.imageUrl}
            name={cf.name}
            colorTheme={cf.colorTheme}
            overlayImageUrl={cf.topItem?.imageUrl ?? null}
            overlayName={cf.topItem?.name ?? null}
            topRgb={rgb}
            overlayMaxHeight={84}
            overlayMaxWidthPct={62}
          />
        </div>
        <div className="relative z-[1] flex flex-col gap-1 px-3 pb-3">
          <div className="truncate text-[12px] font-bold uppercase tracking-[0.04em]"
            style={{ color: 'var(--color-label-primary)' }}>
            {cf.name}
          </div>
          <div className="text-[14px] font-extrabold tabular-nums"
            style={{ color: 'var(--color-accent)' }}>
            {formatUsd(BigInt(cf.priceCC))}
          </div>
        </div>

        {/* Hover ring */}
        <span
          className="pointer-events-none absolute inset-0 rounded-[14px] opacity-0 transition-opacity group-hover:opacity-100"
          style={{ boxShadow: `0 12px 30px rgba(${rgb},0.35), 0 0 0 1.5px rgba(${rgb},0.5)` }}
          aria-hidden
        />
      </Link>
    </Tilt>
  );
}

/* ─────────── Category games band ─────────── */

const CATEGORY_GAMES = [
  { slug: 'case-battles', label: 'Case Battles', tagline: '1v1 / 2v2 / 4-way',  color: '#0a84ff' },
  { slug: 'crash',        label: 'Crash',        tagline: 'Multiplier yarış',  color: '#ef4444' },
  { slug: 'roulette',     label: 'Roulette',     tagline: 'Kırmızı / Siyah',  color: '#22c55e' },
  { slug: 'mines',        label: 'Mines',        tagline: 'Mayın tarlası',    color: '#bf5af2' },
  { slug: 'plinko',       label: 'Plinko',       tagline: 'Topu düşür',       color: '#facc15' },
  { slug: 'upgrader',     label: 'Upgrader',     tagline: 'Skin yükselt',     color: '#f97316' },
];

function CategoryGames() {
  return (
    <section>
      <header className="mb-5 flex items-end justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-[28px] font-extrabold tracking-[-0.02em]"
            style={{ color: 'var(--color-label-primary)' }}>
            <Swords size={22} style={{ color: 'var(--color-accent)' }} />
            Hızlı Başla
          </h2>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--color-label-tertiary)' }}>
            Favori oyun moduna tek tıkla gir
          </p>
        </div>
      </header>
      <RevealStagger stagger={60}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {CATEGORY_GAMES.map((g) => (
            <CategoryTile key={g.slug} game={g} />
          ))}
        </div>
      </RevealStagger>
    </section>
  );
}

function CategoryTile({ game }: { game: { slug: string; label: string; tagline: string; color: string } }) {
  return (
    <Tilt max={10} scale={1.04} glare>
      <Link
        href={`/games/${game.slug}`}
        className="group relative flex aspect-square w-full flex-col items-stretch justify-end overflow-hidden rounded-[16px] border transition-all"
        style={{
          background: 'var(--color-surface-primary)',
          borderColor: `color-mix(in srgb, ${game.color} 35%, var(--color-border-default))`,
        }}
      >
        {/* AI-generated game artwork — generated via Fal.ai flux/schnell,
            see scripts/gen-game-tiles.mjs. JPEG ~150KB each. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/games/${game.slug}/tile.jpg`}
          alt=""
          aria-hidden
          className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-[1.08]"
          loading="lazy"
        />

        {/* Top color-tint vignette — keeps the family palette while letting
            the AI art breathe. */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: `linear-gradient(180deg, color-mix(in srgb, ${game.color} 22%, transparent) 0%, transparent 35%, rgba(0,0,0,0.10) 60%, rgba(0,0,0,0.78) 100%)`,
          }}
          aria-hidden
        />

        {/* Hover shimmer */}
        <div className="absolute inset-0 opacity-0 transition-opacity group-hover:opacity-100">
          <Shimmer color={`color-mix(in srgb, ${game.color} 35%, transparent)`} duration={1800} />
        </div>

        {/* Top-right arrow */}
        <span
          className="absolute right-2.5 top-2.5 flex size-7 items-center justify-center rounded-full backdrop-blur-sm transition-transform group-hover:scale-110"
          style={{
            background: `color-mix(in srgb, ${game.color} 80%, transparent)`,
            color: '#fff',
            boxShadow: `0 4px 12px color-mix(in srgb, ${game.color} 45%, transparent)`,
          }}
        >
          <ArrowUpRight size={14} strokeWidth={2.8} />
        </span>

        {/* Bottom text block — sits above the dark gradient base */}
        <div className="relative z-[1] flex flex-col gap-0.5 p-3">
          <div
            className="truncate text-[15px] font-extrabold uppercase tracking-[0.04em] text-white"
            style={{ textShadow: '0 2px 8px rgba(0,0,0,0.45)' }}
          >
            {game.label}
          </div>
          <div
            className="truncate text-[11px] font-semibold"
            style={{ color: 'rgba(255,255,255,0.78)', textShadow: '0 1px 4px rgba(0,0,0,0.5)' }}
          >
            {game.tagline}
          </div>
        </div>

        {/* Hover outline ring */}
        <span
          className="pointer-events-none absolute inset-0 rounded-[16px] opacity-0 transition-opacity group-hover:opacity-100"
          style={{ boxShadow: `0 14px 32px color-mix(in srgb, ${game.color} 35%, transparent), 0 0 0 1.5px ${game.color}` }}
          aria-hidden
        />
      </Link>
    </Tilt>
  );
}

/* ─────────── Featured grid — premium case showcase ─────────── */

function FeaturedGrid({ cases }: { cases: HomeCase[] }) {
  return (
    <section>
      <header className="mb-5 flex items-end justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-[28px] font-extrabold tracking-[-0.02em]"
            style={{ color: 'var(--color-label-primary)' }}>
            <Crown size={22} style={{ color: '#facc15' }} />
            Premium Vitrin
          </h2>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--color-label-tertiary)' }}>
            Yüksek değerli skin barındıran kasalar
          </p>
        </div>
        <Link href="/games/case-opening"
          className="group inline-flex items-center gap-1 text-[13px] font-bold"
          style={{ color: 'var(--color-accent)' }}>
          Tüm kasalar
          <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
        </Link>
      </header>
      <RevealStagger stagger={70}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {cases.map((cf) => (
            <PremiumCard key={cf.id} cf={cf} />
          ))}
        </div>
      </RevealStagger>
    </section>
  );
}

function PremiumCard({ cf }: { cf: HomeCase }) {
  const rgb = cf.topItem ? (RARITY_GLOW_RGB as Record<string, string>)[cf.topItem.rarity] ?? '120,120,120' : '120,120,120';
  return (
    <Tilt max={8} scale={1.03}>
      <Link
        href={`/games/case-opening/${cf.slug}`}
        className="group relative flex flex-col overflow-hidden rounded-[18px] border transition-all"
        style={{
          background:
            'linear-gradient(180deg, color-mix(in srgb, var(--color-surface-primary) 92%, transparent), var(--color-surface-primary))',
          borderColor: 'var(--color-border-default)',
          boxShadow: cf.isFeatured ? `0 8px 24px rgba(${rgb},0.15)` : undefined,
        }}
      >
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(ellipse 75% 65% at 50% 35%, rgba(${rgb},0.30) 0%, transparent 70%)`,
          }}
          aria-hidden
        />

        {/* SALE / FEATURED chips */}
        <div className="absolute left-3 top-3 z-10 flex gap-1.5">
          {cf.isOnSale && (
            <span className="rounded-[6px] px-2 py-0.5 text-[10px] font-extrabold uppercase text-white"
              style={{ background: 'linear-gradient(135deg,#ef4444,#dc2626)', letterSpacing: '0.12em' }}>
              Sale
            </span>
          )}
          {cf.isFeatured && (
            <span className="rounded-[6px] px-2 py-0.5 text-[10px] font-extrabold uppercase"
              style={{ background: 'var(--color-accent)', color: 'var(--color-label-inverted)', letterSpacing: '0.10em' }}>
              Hot
            </span>
          )}
        </div>

        <div className="relative z-[1] flex h-[260px] items-center justify-center px-4 pt-3">
          <CaseArt
            imageUrl={cf.imageUrl}
            name={cf.name}
            colorTheme={cf.colorTheme}
            overlayImageUrl={cf.topItem?.imageUrl ?? null}
            overlayName={cf.topItem?.name ?? null}
            topRgb={rgb}
            overlayMaxHeight={140}
            overlayMaxWidthPct={62}
          />
        </div>

        <div className="relative z-[1] flex flex-col items-center gap-2 px-4 pb-4">
          <h3 className="truncate text-center text-[15px] font-extrabold uppercase tracking-[0.04em]"
            style={{ color: 'var(--color-label-primary)' }}>
            {cf.name}
          </h3>
          <span
            className="flex h-10 items-center rounded-[10px] px-5 text-[16px] font-extrabold tabular-nums text-white shadow-[0_4px_14px_rgba(22,163,74,0.40)] transition-transform group-hover:scale-105"
            style={{ background: 'linear-gradient(135deg, #16a34a, #15803d)' }}
          >
            {formatUsd(BigInt(cf.priceCC))}
          </span>
        </div>

        <span
          className="pointer-events-none absolute inset-0 rounded-[18px] opacity-0 transition-opacity group-hover:opacity-100"
          style={{ boxShadow: `0 16px 40px rgba(${rgb},0.40), 0 0 0 1.5px rgba(${rgb},0.55)` }}
          aria-hidden
        />
      </Link>
    </Tilt>
  );
}

/* ─────────── Trust band — closing reassurance ─────────── */

function TrustBand() {
  const items = [
    { icon: ShieldCheck, title: 'Provably Fair', body: 'HMAC-SHA256, açık-kaynak verifier, her round bağımsız doğrulanabilir.' },
    { icon: Timer,       title: 'Anlık ödeme',   body: 'Cash-out anında bakiyene yansır. Donmuş value yok, kazandığın senin.' },
    { icon: Zap,         title: 'Düşük komisyon', body: 'Sadece %5 entry fee. Sektör ortalamasının altında.' },
  ];
  return (
    <section>
      <RevealStagger stagger={90}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {items.map((it) => {
            const Icon = it.icon;
            return (
              <div key={it.title}
                className="rounded-[16px] border p-5"
                style={{
                  background: 'var(--color-surface-primary)',
                  borderColor: 'var(--color-border-default)',
                }}>
                <div className="flex size-10 items-center justify-center rounded-full"
                  style={{
                    background: 'color-mix(in srgb, var(--color-accent) 14%, var(--color-surface-tertiary))',
                    color: 'var(--color-accent)',
                  }}>
                  <Icon size={18} />
                </div>
                <h3 className="mt-3 text-[15px] font-extrabold"
                  style={{ color: 'var(--color-label-primary)' }}>
                  {it.title}
                </h3>
                <p className="mt-1 text-[12px] leading-relaxed"
                  style={{ color: 'var(--color-label-tertiary)' }}>
                  {it.body}
                </p>
              </div>
            );
          })}
        </div>
      </RevealStagger>
    </section>
  );
}
