'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Eye, Plus, Swords, Users, Trophy, Zap } from 'lucide-react';
import { FloatingParticles, RevealStagger, Shimmer, Tilt } from '@/components/fx';
import { formatUsd } from '@/lib/format';
import type { BattleSerialised, LobbySnapshot } from '@/lib/case-battle-room';
import type { SkinRarity } from '@/lib/case-opening';
import { CreateBattleModal } from './create-modal';

export interface LobbyCase {
  id: string;
  slug: string;
  name: string;
  category: string;
  priceCC: string;
  imageUrl: string;
  isFeatured: boolean;
  isOnSale: boolean;
  colorTheme: string | null;
  topItems: { skinId: string; name: string; rarity: SkinRarity; imageUrl: string | null; priceCC: string }[];
}

interface Props {
  cases: LobbyCase[];
  initialSnapshot: LobbySnapshot;
}

type ModeFilter = 'all' | 'classic' | 'crazy' | 'terminal' | 'group';

const MODE_LABELS: Record<ModeFilter, string> = {
  all: 'Tümü',
  classic: 'Classic',
  crazy: 'Crazy',
  terminal: 'Terminal',
  group: 'Group',
};

// Mode chip artwork — 'all' has no image, others get a thumbnail.
const MODE_IMAGES: Record<Exclude<ModeFilter, 'all'>, string> = {
  classic:  '/scenes/case-battles-mode-classic.jpg',
  crazy:    '/scenes/case-battles-mode-crazy.jpg',
  terminal: '/scenes/case-battles-mode-terminal.jpg',
  group:    '/scenes/case-battles-mode-group.jpg',
};

// Fiyat range cap'i ($) — slider'ın üst sınırı. Üstte kalan battle'lar yine
// gösterilir (cap = ∞ semantiği).
const PRICE_MAX = 1000;

export function CaseBattlesLobby({ cases, initialSnapshot }: Props) {
  const [snap, setSnap] = useState<LobbySnapshot>(initialSnapshot);
  const [createOpen, setCreateOpen] = useState(false);
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all');
  const [priceMin, setPriceMin] = useState<number>(0);
  const [priceMax, setPriceMax] = useState<number>(PRICE_MAX);

  // Poll every 1.5s for fresh lobby state.
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch('/api/games/case-battles/lobby/list', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as LobbySnapshot;
        if (!cancelled) setSnap(data);
      } catch {
        // Network blip — keep last snapshot, try again next tick.
      }
    };
    const handle = window.setInterval(run, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(handle);
    };
  }, []);

  // Fiyat aralığını battle.buyInCC'ye uygulayan ortak predicate.
  // buyInCC cents cinsinden bigint string; UI'da $ olarak gösterilir.
  // Üst sınır PRICE_MAX'a oturduysa "tavansız" davran.
  const matchesPriceRange = (buyInCcStr: string): boolean => {
    const dollars = Number(BigInt(buyInCcStr)) / 100;
    if (dollars < priceMin) return false;
    if (priceMax < PRICE_MAX && dollars > priceMax) return false;
    return true;
  };

  const filteredActive = useMemo(
    () =>
      snap.active
        .filter((b) => modeFilter === 'all' || b.mode === modeFilter)
        .filter((b) => matchesPriceRange(b.buyInCC)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snap.active, modeFilter, priceMin, priceMax],
  );
  const filteredOpen = useMemo(
    () =>
      snap.open
        .filter((b) => modeFilter === 'all' || b.mode === modeFilter)
        .filter((b) => matchesPriceRange(b.buyInCC)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snap.open, modeFilter, priceMin, priceMax],
  );
  const hasAny = filteredActive.length + filteredOpen.length > 0;

  const topRecent = useMemo(() => {
    return [...snap.recent].sort((a, b) => Number(BigInt(b.potCC) - BigInt(a.potCC))).slice(0, 3);
  }, [snap]);

  return (
    <div className="flex flex-col gap-6 p-[18px_24px_28px]">
      {/* Hero banner — Teko display title + cinematic backdrop + accent CTA */}
      <section
        className="relative flex min-h-[200px] flex-wrap items-end justify-between gap-3 overflow-hidden rounded-[18px] border p-6 sm:p-7"
        style={{
          background:
            'linear-gradient(135deg, color-mix(in srgb, var(--color-accent) 12%, var(--color-surface-primary)) 0%, var(--color-surface-primary) 70%)',
          borderColor: 'var(--color-separator)',
        }}
      >
        {/* Cinematic backdrop — right-aligned crossed swords + dual cases */}
        <Image
          src="/scenes/case-battles-hero.jpg"
          alt=""
          aria-hidden
          fill
          priority
          sizes="(max-width: 1280px) 100vw, 1180px"
          className="object-cover"
          style={{ opacity: 0.55, objectPosition: 'right center' }}
        />
        {/* Left-side darkening gradient so text stays legible over the art */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(11,13,18,0.96) 0%, rgba(11,13,18,0.82) 35%, rgba(11,13,18,0.45) 65%, rgba(11,13,18,0.2) 100%)',
          }}
          aria-hidden
        />
        <FloatingParticles count={18} color="rgba(34,197,94,0.30)" size={2.5} />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 50% 70% at 14% 50%, color-mix(in srgb, var(--color-accent) 18%, transparent), transparent 60%)',
          }}
          aria-hidden
        />
        <div className="relative z-[1] flex flex-col gap-2">
          <div className="inline-flex w-fit items-center gap-2 rounded-full border px-3 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em]"
            style={{
              borderColor: 'var(--color-accent)',
              color: 'var(--color-accent)',
              background: 'color-mix(in srgb, var(--color-accent) 14%, transparent)',
            }}>
            <Swords size={11} /> 1v1 · 2v2 · 4-way
          </div>
          <h1
            className="uppercase leading-none"
            style={{
              color: 'var(--color-label-primary)',
              fontFamily: 'var(--font-display), sans-serif',
              fontWeight: 700,
              fontSize: 56,
              letterSpacing: '0.01em',
            }}
          >
            Case Battles
          </h1>
          <p className="mt-1 max-w-[480px] text-[14px]" style={{ color: 'var(--color-label-secondary)' }}>
            Aynı kasaları aynı anda aç. En yüksek değer (ya da en düşük) potu alır.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="group relative z-[1] inline-flex h-12 items-center gap-2 overflow-hidden rounded-[12px] px-6 text-[14px] font-extrabold uppercase tracking-[0.06em] text-white shadow-[0_6px_18px_rgba(34,197,94,0.40)] transition-transform hover:scale-[1.03] active:scale-[0.98]"
          style={{ background: 'linear-gradient(135deg, #22c55e, #15803d)' }}
        >
          <Shimmer color="rgba(255,255,255,0.15)" duration={2600} className="absolute inset-0">
            <span className="invisible">.</span>
          </Shimmer>
          <span className="relative z-[1] flex items-center gap-2">
            <Plus size={18} strokeWidth={3} /> Battle Kur
          </span>
        </button>
      </section>

      {/* Top battles */}
      {topRecent.length > 0 && (
        <section>
          <h2 className="mb-3 flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: 'var(--color-label-tertiary)' }}>
            <Trophy size={14} /> Bugünün En Büyük Potları
          </h2>
          <RevealStagger stagger={70}>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {topRecent.map((b) => (
                <Tilt key={b.id} max={6} scale={1.02} glare>
                  <TopBattleCard battle={b} />
                </Tilt>
              ))}
            </div>
          </RevealStagger>
        </section>
      )}

      {/* Filter row — mode chips + price range */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex flex-wrap gap-[3px] rounded-[12px] border p-[3px]"
          style={{ background: 'var(--color-surface-primary)', borderColor: 'var(--color-border-default)' }}>
          {(Object.keys(MODE_LABELS) as ModeFilter[]).map((m) => {
            const active = m === modeFilter;
            const img = m !== 'all' ? MODE_IMAGES[m] : null;
            return (
              <button
                key={m}
                type="button"
                onClick={() => setModeFilter(m)}
                className="flex items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[12px] font-bold uppercase transition-colors"
                style={{
                  letterSpacing: '0.06em',
                  background: active ? 'var(--color-accent)' : 'transparent',
                  color: active ? 'var(--color-label-inverted)' : 'var(--color-label-secondary)',
                }}
              >
                {img && (
                  <span
                    className="relative inline-block overflow-hidden rounded-[6px]"
                    style={{ width: 22, height: 22 }}
                  >
                    <Image src={img} alt="" aria-hidden fill sizes="22px" className="object-cover" />
                  </span>
                )}
                {MODE_LABELS[m]}
              </button>
            );
          })}
        </div>

        <PriceRangeFilter
          min={priceMin}
          max={priceMax}
          onChange={(lo, hi) => {
            setPriceMin(lo);
            setPriceMax(hi);
          }}
        />
      </div>

      {!hasAny ? (
        <EmptyState onCreate={() => setCreateOpen(true)} />
      ) : (
        <>
          {filteredActive.length > 0 && (
            <section>
              <h2
                className="mb-3 flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.08em]"
                style={{ color: 'var(--color-system-red)' }}
              >
                <span className="inline-block size-2 animate-pulse rounded-full" style={{ background: 'var(--color-system-red)' }} />
                Canlı Maçlar · {filteredActive.length}
              </h2>
              <BattleTable rows={filteredActive} />
            </section>
          )}
          {filteredOpen.length > 0 && (
            <section>
              <h2
                className="mb-3 flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.08em]"
                style={{ color: 'var(--color-label-tertiary)' }}
              >
                <Users size={14} /> Slot Bekleyen · {filteredOpen.length}
              </h2>
              <BattleTable rows={filteredOpen} />
            </section>
          )}
        </>
      )}

      {/* Recent settled */}
      {snap.recent.length > 0 && (
        <section>
          <h2 className="mb-3 flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: 'var(--color-label-tertiary)' }}>
            <Zap size={14} /> Biten
          </h2>
          <div className="overflow-hidden rounded-[14px] border" style={{ borderColor: 'var(--color-border-default)' }}>
            <table className="w-full border-collapse text-[13px]">
              <tbody>
                {snap.recent.slice(0, 10).map((b) => (
                  <RecentRow key={b.id} battle={b} />
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {createOpen && (
        <CreateBattleModal cases={cases} onClose={() => setCreateOpen(false)} />
      )}
    </div>
  );
}

function BattleRow({ battle }: { battle: BattleSerialised }) {
  const filled = battle.participants.length;
  const total = battle.slotCount;
  return (
    <tr className="border-t" style={{ borderColor: 'var(--color-border-default)' }}>
      <td className="px-4 py-3">
        <div className="inline-flex items-center gap-2 rounded-[8px] px-2 py-1 text-[12px] font-bold"
          style={{ background: 'var(--color-surface-tertiary)', color: 'var(--color-label-primary)' }}>
          <Swords size={12} /> {battle.format.toUpperCase()}
        </div>
      </td>
      <td className="px-4 py-3 font-semibold" style={{ color: 'var(--color-label-secondary)' }}>
        {modeText(battle.mode)}
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-1">
          {battle.cases.slice(0, 4).map((c, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={`${c.caseId}-${i}`} src={c.caseImageUrl} alt={c.caseName}
              className="size-9 rounded-[6px] object-cover" />
          ))}
          {battle.cases.length > 4 && (
            <div className="ml-1 text-[12px] font-bold" style={{ color: 'var(--color-label-tertiary)' }}>
              +{battle.cases.length - 4}
            </div>
          )}
        </div>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-3 text-[12px]" style={{ color: 'var(--color-label-secondary)' }}>
          <span className="inline-flex items-center gap-1">
            <Users size={14} />
            <span className="font-bold tabular-nums" style={{ color: 'var(--color-label-primary)' }}>
              {filled}/{total}
            </span>
          </span>
          {battle.spectatorCount > 0 && (
            <span className="inline-flex items-center gap-1" title="İzleyen">
              <Eye size={13} />
              <span className="font-bold tabular-nums">{battle.spectatorCount}</span>
            </span>
          )}
        </div>
      </td>
      <td className="px-4 py-3 text-right">
        <div className="font-extrabold tabular-nums" style={{ color: 'var(--color-label-primary)' }}>
          {formatUsd(BigInt(battle.potCC))}
        </div>
        <div className="text-[10px]" style={{ color: 'var(--color-label-tertiary)' }}>
          {formatUsd(BigInt(battle.buyInCC))} giriş
        </div>
      </td>
      <td className="px-4 py-3 text-right">
        <Link
          href={`/games/case-battles/${battle.id}`}
          className="inline-flex h-9 items-center rounded-[8px] px-3 text-[12px] font-bold"
          style={{
            background:
              battle.state === 'open' ? 'var(--color-accent)' : 'var(--color-surface-tertiary)',
            color: battle.state === 'open' ? 'var(--color-label-inverted)' : 'var(--color-label-primary)',
          }}
        >
          {battle.state === 'open' ? 'Katıl' : 'İzle'}
        </Link>
      </td>
    </tr>
  );
}

function RecentRow({ battle }: { battle: BattleSerialised }) {
  const winnerNames = battle.winningSlots
    .map((s) => battle.participants.find((p) => p.slot === s)?.username ?? '—')
    .join(', ');
  return (
    <tr className="border-t" style={{ borderColor: 'var(--color-border-default)' }}>
      <td className="px-4 py-3">
        <Link href={`/games/case-battles/${battle.id}`}
          className="text-[13px] font-semibold hover:underline"
          style={{ color: 'var(--color-label-primary)' }}>
          {battle.format.toUpperCase()} · {modeText(battle.mode)}
        </Link>
      </td>
      <td className="px-4 py-3 text-[12px]" style={{ color: 'var(--color-label-secondary)' }}>
        Kazanan: <span className="font-bold" style={{ color: 'var(--color-label-primary)' }}>{winnerNames}</span>
      </td>
      <td className="px-4 py-3 text-right font-extrabold tabular-nums" style={{ color: 'var(--color-system-green)' }}>
        {formatUsd(BigInt(battle.perWinnerPayoutCC ?? '0'))}
      </td>
    </tr>
  );
}

function TopBattleCard({ battle }: { battle: BattleSerialised }) {
  const winnerNames = battle.winningSlots
    .map((s) => battle.participants.find((p) => p.slot === s)?.username ?? '—')
    .join(', ');
  return (
    <Link
      href={`/games/case-battles/${battle.id}`}
      className="group relative overflow-hidden rounded-[14px] border p-5 transition-transform hover:-translate-y-0.5"
      style={{
        background:
          'linear-gradient(135deg, color-mix(in srgb, #facc15 8%, var(--color-surface-primary)) 0%, var(--color-surface-primary) 70%)',
        borderColor: 'color-mix(in srgb, #facc15 30%, var(--color-border-default))',
        boxShadow: '0 10px 28px rgba(250,204,21,0.10)',
      }}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 70% at 20% 50%, rgba(250,204,21,0.16) 0%, transparent 65%)',
        }}
        aria-hidden
      />
      <div className="relative flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.10em]"
        style={{ color: '#a16207' }}>
        <span className="inline-flex items-center gap-1.5">
          <Trophy size={11} /> {battle.format.toUpperCase()} · {modeText(battle.mode)}
        </span>
        <span style={{ color: 'var(--color-label-tertiary)' }}>{battle.cases.length} kasa</span>
      </div>
      <div
        className="relative mt-3 leading-none tabular-nums"
        style={{
          color: 'var(--color-system-green)',
          fontFamily: 'var(--font-display), sans-serif',
          fontWeight: 700,
          fontSize: 34,
          letterSpacing: '0.01em',
        }}
      >
        {formatUsd(BigInt(battle.perWinnerPayoutCC ?? '0'))}
      </div>
      <div className="relative mt-2 truncate text-[12px] font-semibold"
        style={{ color: 'var(--color-label-secondary)' }}>
        🏆 {winnerNames}
      </div>
      <span
        className="pointer-events-none absolute inset-0 rounded-[14px] opacity-0 transition-opacity group-hover:opacity-100"
        style={{ boxShadow: '0 12px 32px rgba(250,204,21,0.20), 0 0 0 1.5px rgba(250,204,21,0.55)' }}
        aria-hidden
      />
    </Link>
  );
}

function BattleTable({ rows }: { rows: BattleSerialised[] }) {
  return (
    <div className="overflow-hidden rounded-[14px] border" style={{ borderColor: 'var(--color-border-default)' }}>
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr className="text-left text-[11px] font-bold uppercase tracking-[0.08em]" style={{ color: 'var(--color-label-tertiary)' }}>
            <th className="px-4 py-3">Format</th>
            <th className="px-4 py-3">Mod</th>
            <th className="px-4 py-3">Kasalar</th>
            <th className="px-4 py-3">Oyuncular</th>
            <th className="px-4 py-3 text-right">Pot</th>
            <th className="px-4 py-3 text-right" />
          </tr>
        </thead>
        <tbody>
          {rows.map((b) => <BattleRow key={b.id} battle={b} />)}
        </tbody>
      </table>
    </div>
  );
}

function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <div
      className="relative overflow-hidden rounded-[14px] border-[1.5px] border-dashed p-12 text-center"
      style={{ borderColor: 'var(--color-border-default)', minHeight: 280 }}
    >
      <Image
        src="/scenes/case-battles-empty.jpg"
        alt=""
        aria-hidden
        fill
        sizes="(max-width: 1280px) 100vw, 1180px"
        className="object-cover"
        style={{ opacity: 0.35, objectPosition: 'center' }}
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(11,13,18,0.55) 0%, rgba(11,13,18,0.85) 100%)',
        }}
        aria-hidden
      />
      <div className="relative z-[1]">
        <Swords size={28} className="mx-auto mb-3" style={{ color: 'var(--color-label-tertiary)' }} />
        <div className="text-[15px] font-bold" style={{ color: 'var(--color-label-primary)' }}>
          Şu an aktif battle yok
        </div>
        <div className="mt-1 text-[12px]" style={{ color: 'var(--color-label-tertiary)' }}>
          İlk battle&apos;ı sen kur.
        </div>
        <button type="button" onClick={onCreate}
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-[10px] px-4 text-[13px] font-bold"
          style={{ background: 'var(--color-accent)', color: 'var(--color-label-inverted)' }}>
          <Plus size={14} /> Battle Kur
        </button>
      </div>
    </div>
  );
}

function modeText(m: BattleSerialised['mode']): string {
  switch (m) {
    case 'classic':  return 'Classic';
    case 'crazy':    return 'Crazy';
    case 'terminal': return 'Terminal';
    case 'group':    return 'Group';
  }
}

/**
 * Dual-handle price range slider. PRICE_MAX'ta sağ tutaç "tavansız" (∞) olarak
 * gösterilir. Range $5 adımlarla — daha ince granülasyon ufak farklarda gürültü
 * yaratır.
 */
function PriceRangeFilter({
  min,
  max,
  onChange,
}: {
  min: number;
  max: number;
  onChange: (lo: number, hi: number) => void;
}) {
  const STEP = 5;
  const minPct = (min / PRICE_MAX) * 100;
  const maxPct = (max / PRICE_MAX) * 100;
  const maxLabel = max >= PRICE_MAX ? '∞' : `$${max}`;

  return (
    <div
      className="flex items-center gap-3 rounded-[12px] border px-3 py-2"
      style={{ background: 'var(--color-surface-primary)', borderColor: 'var(--color-border-default)' }}
    >
      <span className="text-[11px] font-bold uppercase tracking-[0.06em]"
        style={{ color: 'var(--color-label-tertiary)' }}>Fiyat</span>

      <div className="relative h-5 w-[200px]">
        {/* Track background */}
        <div
          className="absolute left-0 right-0 top-1/2 h-[4px] -translate-y-1/2 rounded-full"
          style={{ background: 'var(--color-surface-tertiary)' }}
        />
        {/* Filled portion */}
        <div
          className="absolute top-1/2 h-[4px] -translate-y-1/2 rounded-full"
          style={{
            left: `${minPct}%`,
            right: `${100 - maxPct}%`,
            background: 'var(--color-accent)',
          }}
        />
        {/* Min slider — tüm slider'ı kaplar ama sadece sol tutaç aktif */}
        <input
          type="range"
          min={0}
          max={PRICE_MAX}
          step={STEP}
          value={min}
          onChange={(e) => {
            const v = Math.min(Number(e.target.value), max - STEP);
            onChange(Math.max(0, v), max);
          }}
          className="cb-range-thumb absolute inset-0 h-full w-full appearance-none bg-transparent"
          style={{ pointerEvents: 'none' }}
          aria-label="Minimum fiyat"
        />
        {/* Max slider */}
        <input
          type="range"
          min={0}
          max={PRICE_MAX}
          step={STEP}
          value={max}
          onChange={(e) => {
            const v = Math.max(Number(e.target.value), min + STEP);
            onChange(min, Math.min(PRICE_MAX, v));
          }}
          className="cb-range-thumb absolute inset-0 h-full w-full appearance-none bg-transparent"
          style={{ pointerEvents: 'none' }}
          aria-label="Maksimum fiyat"
        />
      </div>

      <span
        className="min-w-[78px] text-right text-[12px] font-bold tabular-nums"
        style={{ color: 'var(--color-label-primary)' }}
      >
        ${min} – {maxLabel}
      </span>

      {(min > 0 || max < PRICE_MAX) && (
        <button
          type="button"
          onClick={() => onChange(0, PRICE_MAX)}
          className="text-[11px] font-semibold underline-offset-2 hover:underline"
          style={{ color: 'var(--color-label-tertiary)' }}
        >
          Sıfırla
        </button>
      )}

      <style jsx>{`
        /* Sadece thumb'a pointer-events ver — track'leri üst üste koyduğumuz
           için kullanıcı tutaca tıklayabilmeli ama track tıklamaları geçirmeli. */
        .cb-range-thumb::-webkit-slider-thumb {
          pointer-events: auto;
          -webkit-appearance: none;
          appearance: none;
          height: 16px;
          width: 16px;
          border-radius: 50%;
          background: var(--color-accent);
          border: 2px solid var(--color-surface-primary);
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
          cursor: grab;
        }
        .cb-range-thumb::-webkit-slider-thumb:active {
          cursor: grabbing;
        }
        .cb-range-thumb::-moz-range-thumb {
          pointer-events: auto;
          height: 16px;
          width: 16px;
          border-radius: 50%;
          background: var(--color-accent);
          border: 2px solid var(--color-surface-primary);
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
          cursor: grab;
        }
        .cb-range-thumb::-moz-range-thumb:active {
          cursor: grabbing;
        }
      `}</style>
    </div>
  );
}
