'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useClerk, useUser } from '@clerk/nextjs';
import {
  Check, ChevronDown, Copy, ExternalLink, LogOut, Package,
  Pin, Search, Trophy, Lock,
} from 'lucide-react';
import { useWallet, type InventoryItem, type HistoryEntry } from '@/lib/store';
import { useProfile } from '@/lib/profile';
import { useProfileSummary, type Achievement } from '@/lib/profile-derived';
import { formatUsd } from '@/lib/format';
import { tierForWagered, nextTierFor } from '@/lib/rewards-store';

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
  accentSoft: 'rgba(16,185,129,0.08)',
} as const;

const RARITY_COLOR: Record<string, string> = {
  consumer:   '#9ca3af',
  industrial: '#60a5fa',
  milspec:    '#3b82f6',
  restricted: '#a855f7',
  classified: '#ec4899',
  covert:     '#ef4444',
  contraband: '#fbbf24',
};

const RARITY_RANK: Record<string, number> = {
  consumer: 0, industrial: 1, milspec: 2, restricted: 3,
  classified: 4, covert: 5, contraband: 6,
};

type TabKey = 'overview' | 'inventory' | 'history' | 'settings';

function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60_000);
  if (m < 1) return 'şimdi';
  if (m < 60) return `${m}dk`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}sa`;
  const days = Math.floor(h / 24);
  if (days < 7) return `${days}g`;
  return new Date(ts).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

function maskEmail(email: string): string {
  const [user, domain] = email.split('@');
  if (user === undefined || domain === undefined) return email;
  if (user.length <= 2) return `${user[0]!}***@${domain}`;
  return `${user.slice(0, 2)}***@${domain}`;
}

/* ─── Hero ──────────────────────────────────────────────────────────── */

function Hero({
  pinned,
  level,
  xpIntoLevel,
  xpForNextLevel,
  wageredCC,
}: {
  pinned: InventoryItem | null;
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  wageredCC: bigint;
}) {
  const { user } = useUser();
  const tier = useMemo(() => tierForWagered(wageredCC), [wageredCC]);
  const nextTier = nextTierFor(tier.level);

  const username = user?.username ?? user?.firstName ?? 'Oyuncu';
  const imageUrl = user?.imageUrl;
  const memberSince = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString('tr-TR', { year: 'numeric', month: 'long' })
    : null;

  const xpPct = Math.min(100, Math.max(0, (xpIntoLevel / Math.max(1, xpForNextLevel)) * 100));

  return (
    <section className="relative overflow-hidden rounded-2xl border" style={{
      borderColor: COL.border, background: COL.surface, minHeight: 320,
    }}>
      <Image
        src="/scenes/profile-hero.jpg"
        alt=""
        aria-hidden
        fill
        priority
        sizes="(max-width: 1280px) 100vw, 1180px"
        className="object-cover"
        style={{ opacity: 0.5, objectPosition: 'right center' }}
      />
      <div className="absolute inset-0" style={{
        background: 'linear-gradient(90deg, rgba(19,22,28,0.98) 0%, rgba(19,22,28,0.84) 45%, rgba(19,22,28,0.30) 100%)',
      }} />

      <div className="relative z-10 grid items-center gap-6 px-6 py-7 sm:px-10 md:grid-cols-[1fr_360px]">
        {/* Left — identity + level */}
        <div className="min-w-0">
          <div className="flex items-center gap-5">
            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border" style={{
              borderColor: COL.borderHi, background: COL.accent,
            }}>
              {imageUrl !== undefined ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imageUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[32px] font-semibold" style={{ color: '#06241b' }}>
                  {username.slice(0, 1).toUpperCase()}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-[28px] font-semibold leading-none tracking-tight sm:text-[34px]" style={{
                color: COL.textHi,
                textShadow: '0 2px 18px rgba(0,0,0,0.65)',
              }}>
                {username}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
                <Link
                  href="/vip"
                  className="inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-semibold transition-colors hover:border-white/30"
                  style={{
                    borderColor: COL.accent, background: COL.accentDim, color: COL.accent,
                  }}
                >
                  {tier.name}
                  <span style={{ color: COL.text }}>· %{tier.rakebackPct.toFixed(1)}</span>
                </Link>
                {memberSince !== null && (
                  <span style={{ color: COL.textLo }}>
                    Üye: {memberSince}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Level + XP bar */}
          <div className="mt-6">
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
                  Seviye
                </span>
                <span className="text-[26px] font-bold leading-none tabular-nums" style={{ color: COL.textHi }}>
                  {level}
                </span>
              </div>
              <span className="text-[11px] tabular-nums" style={{ color: COL.textLo }}>
                {xpIntoLevel.toLocaleString('tr-TR')} / {xpForNextLevel.toLocaleString('tr-TR')} XP
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: 'rgba(255,255,255,0.06)' }}>
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${xpPct}%`, background: COL.accent }}
              />
            </div>
            {nextTier !== null && (
              <div className="mt-2 text-[11px]" style={{ color: COL.textXLo }}>
                Sıradaki rütbe: <span style={{ color: COL.text }}>{nextTier.name}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right — pinned showcase skin */}
        <PinnedShowcase pinned={pinned} />
      </div>
    </section>
  );
}

function PinnedShowcase({ pinned }: { pinned: InventoryItem | null }) {
  if (pinned === null) {
    return (
      <div
        className="relative hidden h-[210px] items-center justify-center overflow-hidden rounded-xl border md:flex"
        style={{
          borderColor: COL.border,
          background: `radial-gradient(120% 80% at 50% 50%, ${COL.accentSoft} 0%, transparent 60%), ${COL.surface2}`,
        }}
      >
        <div className="text-center">
          <Pin className="mx-auto mb-2 h-5 w-5" style={{ color: COL.textXLo }} strokeWidth={1.8} />
          <div className="text-[12px]" style={{ color: COL.textLo }}>
            Envanter tab'ından bir skin'i sabitle
          </div>
        </div>
      </div>
    );
  }

  const tint = RARITY_COLOR[pinned.skin.rarity] ?? COL.accent;

  return (
    <div
      className="group relative hidden h-[210px] overflow-hidden rounded-xl border md:block"
      style={{
        borderColor: `${tint}44`,
        background: `radial-gradient(140% 100% at 50% 50%, ${tint}1c 0%, transparent 65%), ${COL.surface2}`,
      }}
    >
      <div className="absolute inset-0 flex items-center justify-center px-6">
        {pinned.skin.imageUrl !== '' ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={pinned.skin.imageUrl}
            alt=""
            className="max-h-[170px] w-auto object-contain drop-shadow-[0_8px_18px_rgba(0,0,0,0.55)] transition-transform duration-500 group-hover:scale-[1.04]"
            style={{ filter: 'drop-shadow(0 0 24px rgba(16,185,129,0.18))' }}
          />
        ) : (
          <Package className="h-12 w-12" style={{ color: COL.textXLo }} />
        )}
      </div>
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3"
        style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.7), transparent)' }}>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest" style={{ color: tint }}>
            <Pin className="h-2.5 w-2.5" strokeWidth={3} />
            Sabit
          </div>
          <div className="mt-0.5 truncate text-[13px] font-semibold" style={{ color: COL.textHi }}>
            {pinned.skin.weapon} · {pinned.skin.name}
          </div>
        </div>
        <div className="text-right text-[12px] font-semibold tabular-nums" style={{ color: COL.accent }}>
          {formatUsd(pinned.skin.priceCC)}
        </div>
      </div>
    </div>
  );
}

/* ─── Stat strip ────────────────────────────────────────────────────── */

function StatStrip({
  rounds,
  wageredCC,
  biggestWin,
  biggestWinSkin,
}: {
  rounds: number;
  wageredCC: bigint;
  biggestWin: bigint;
  biggestWinSkin: HistoryEntry | null;
}) {
  return (
    <section className="grid gap-2 sm:grid-cols-3">
      <Stat label="Toplam çevrim" value={formatUsd(wageredCC)} accent />
      <Stat label="Oynanan round" value={rounds.toLocaleString('tr-TR')} />
      <Stat
        label="En yüksek drop"
        value={biggestWin > 0n ? formatUsd(biggestWin) : '—'}
        sub={biggestWinSkin?.wonSkinName ?? null}
      />
    </section>
  );
}

function Stat({ label, value, sub, accent }: {
  label: string;
  value: string;
  sub?: string | null;
  accent?: boolean;
}) {
  return (
    <div className="rounded-xl border px-4 py-3" style={{
      borderColor: COL.border, background: COL.surface, minHeight: 72,
    }}>
      <div className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
        {label}
      </div>
      <div className="mt-1.5 truncate text-[20px] font-semibold leading-none tabular-nums" style={{
        color: accent === true ? COL.accent : COL.textHi,
      }}>
        {value}
      </div>
      {sub !== undefined && sub !== null && sub !== '' && (
        <div className="mt-1 truncate text-[11px]" style={{ color: COL.textLo }}>
          {sub}
        </div>
      )}
    </div>
  );
}

/* ─── Tabs ──────────────────────────────────────────────────────────── */

function TabBar({ tab, setTab, inventoryCount, historyCount }: {
  tab: TabKey;
  setTab: (t: TabKey) => void;
  inventoryCount: number;
  historyCount: number;
}) {
  const tabs: { key: TabKey; label: string; badge?: string }[] = [
    { key: 'overview', label: 'Özet' },
    { key: 'inventory', label: 'Envanter', badge: inventoryCount.toString() },
    { key: 'history', label: 'Geçmiş', badge: historyCount > 0 ? historyCount.toString() : undefined },
    { key: 'settings', label: 'Ayarlar' },
  ];
  return (
    <div className="flex items-center gap-1 overflow-x-auto rounded-xl border p-1" style={{
      borderColor: COL.border, background: COL.surface,
    }}>
      {tabs.map((t) => {
        const active = tab === t.key;
        return (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-[12px] font-semibold transition-colors"
            style={{
              background: active ? COL.accentDim : 'transparent',
              color: active ? COL.accent : COL.text,
            }}
          >
            {t.label}
            {t.badge !== undefined && (
              <span
                className="rounded px-1 text-[10px] tabular-nums"
                style={{
                  background: active ? 'rgba(16,185,129,0.22)' : 'rgba(255,255,255,0.06)',
                  color: active ? COL.accent : COL.textLo,
                }}
              >
                {t.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ─── Overview: activity feed + achievements ───────────────────────── */

function OverviewTab({ achievements }: { achievements: Achievement[] }) {
  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_360px]">
      <ActivityFeed />
      <AchievementsCard achievements={achievements} />
    </div>
  );
}

function ActivityFeed() {
  const summary = useProfileSummary();
  const entries = summary.recentActivity.slice(0, 8);

  return (
    <section className="overflow-hidden rounded-xl border" style={{
      borderColor: COL.border, background: COL.surface,
    }}>
      <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: COL.border }}>
        <h2 className="text-[14px] font-semibold" style={{ color: COL.textHi }}>
          Son aktivite
        </h2>
      </div>
      {entries.length === 0 ? (
        <div className="px-5 py-10 text-center text-[12px]" style={{ color: COL.textLo }}>
          Henüz aktivite yok.
        </div>
      ) : (
        <div className="divide-y" style={{ borderColor: COL.border }}>
          {entries.map((e) => {
            const positive = e.netCC > 0n;
            const rarityColor = e.rarity !== undefined ? RARITY_COLOR[e.rarity] ?? COL.borderHi : COL.borderHi;
            return (
              <div key={e.id} className="flex items-center gap-3 px-5 py-2.5">
                <span
                  className="h-7 w-1 shrink-0 rounded-full"
                  style={{ background: rarityColor }}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium" style={{ color: COL.textHi }}>
                    {e.label}
                  </div>
                  <div className="truncate text-[11px]" style={{ color: COL.textLo }}>
                    {e.resultLabel}
                  </div>
                </div>
                <span className="shrink-0 text-right text-[13px] font-semibold tabular-nums" style={{
                  color: positive ? COL.accent : COL.text,
                }}>
                  {positive ? '+' : ''}{formatUsd(e.netCC)}
                </span>
                <span className="shrink-0 text-right text-[11px] tabular-nums" style={{ color: COL.textXLo }}>
                  {relativeTime(e.endedAt)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function AchievementsCard({ achievements }: { achievements: Achievement[] }) {
  const earned = achievements.filter((a) => a.earned).length;

  return (
    <section className="overflow-hidden rounded-xl border" style={{
      borderColor: COL.border, background: COL.surface,
    }}>
      <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: COL.border }}>
        <h2 className="inline-flex items-center gap-2 text-[14px] font-semibold" style={{ color: COL.textHi }}>
          <Trophy className="h-3.5 w-3.5" style={{ color: COL.accent }} />
          Başarımlar
        </h2>
        <span className="text-[12px] tabular-nums" style={{ color: COL.textLo }}>
          {earned}/{achievements.length}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-2 p-3">
        {achievements.map((a) => (
          <AchievementBadge key={a.id} a={a} />
        ))}
      </div>
    </section>
  );
}

function AchievementBadge({ a }: { a: Achievement }) {
  const earned = a.earned;
  return (
    <div
      title={`${a.name} — ${a.description}`}
      className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border p-1.5 transition-colors"
      style={{
        borderColor: earned ? `${COL.accent}55` : COL.border,
        background: earned ? COL.accentSoft : COL.surface2,
      }}
    >
      {earned ? (
        <Trophy className="h-5 w-5" style={{ color: COL.accent }} strokeWidth={2} />
      ) : (
        <Lock className="h-4 w-4" style={{ color: COL.textXLo }} />
      )}
      <div className="line-clamp-2 text-center text-[9px] font-semibold leading-tight" style={{
        color: earned ? COL.text : COL.textXLo,
      }}>
        {a.name}
      </div>
    </div>
  );
}

/* ─── Inventory tab ─────────────────────────────────────────────────── */

type InventorySort = 'value-desc' | 'value-asc' | 'rarity' | 'recent';

function InventoryTab() {
  const inventory = useWallet((s) => s.inventory);
  const pinnedId = useProfile((s) => s.pinnedInstanceId);
  const setPinned = useProfile((s) => s.setPinnedInstanceId);
  const [sort, setSort] = useState<InventorySort>('value-desc');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items = q === ''
      ? inventory
      : inventory.filter((i) =>
          i.skin.name.toLowerCase().includes(q) ||
          i.skin.weapon.toLowerCase().includes(q),
        );
    const sorted = [...items];
    switch (sort) {
      case 'value-desc':
        sorted.sort((a, b) => Number(b.skin.priceCC - a.skin.priceCC));
        break;
      case 'value-asc':
        sorted.sort((a, b) => Number(a.skin.priceCC - b.skin.priceCC));
        break;
      case 'rarity':
        sorted.sort((a, b) => (RARITY_RANK[b.skin.rarity] ?? 0) - (RARITY_RANK[a.skin.rarity] ?? 0));
        break;
      case 'recent':
        sorted.sort((a, b) => b.acquiredAt - a.acquiredAt);
        break;
    }
    return sorted;
  }, [inventory, sort, query]);

  if (inventory.length === 0) {
    return (
      <section className="rounded-xl border px-6 py-12 text-center" style={{
        borderColor: COL.border, background: COL.surface,
      }}>
        <Package className="mx-auto mb-3 h-7 w-7" style={{ color: COL.textXLo }} strokeWidth={1.6} />
        <div className="text-[13px]" style={{ color: COL.textLo }}>
          Envanter boş.
        </div>
        <Link
          href="/games/case-opening"
          className="mt-4 inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-semibold"
          style={{ background: COL.accent, color: '#06241b' }}
        >
          Case aç
        </Link>
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-xl border" style={{
      borderColor: COL.border, background: COL.surface,
    }}>
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3" style={{ borderColor: COL.border }}>
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2" style={{ color: COL.textXLo }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Skin ara…"
            className="h-8 w-full rounded-md border bg-transparent pl-8 pr-3 text-[12px] outline-none focus:border-white/30"
            style={{ borderColor: COL.border, color: COL.text }}
          />
        </div>
        <div className="relative">
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as InventorySort)}
            className="h-8 cursor-pointer appearance-none rounded-md border bg-transparent pl-3 pr-8 text-[12px] outline-none focus:border-white/30"
            style={{ borderColor: COL.border, color: COL.text, background: COL.surface2 }}
          >
            <option value="value-desc">Değer ↓</option>
            <option value="value-asc">Değer ↑</option>
            <option value="rarity">Nadirlik</option>
            <option value="recent">En yeni</option>
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2" style={{ color: COL.textXLo }} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {filtered.map((item) => {
          const isPinned = pinnedId === item.instanceId;
          const tint = RARITY_COLOR[item.skin.rarity] ?? COL.borderHi;
          return (
            <div
              key={item.instanceId}
              className="group relative overflow-hidden rounded-lg border transition-all hover:-translate-y-0.5"
              style={{
                borderColor: isPinned ? COL.accent : `${tint}55`,
                background: `linear-gradient(180deg, ${tint}10 0%, ${COL.surface2} 80%)`,
              }}
            >
              <button
                type="button"
                onClick={() => setPinned(isPinned ? null : item.instanceId)}
                className="absolute right-1.5 top-1.5 z-10 inline-flex h-6 w-6 items-center justify-center rounded-md border opacity-0 transition-opacity group-hover:opacity-100"
                style={{
                  borderColor: isPinned ? COL.accent : COL.borderHi,
                  background: isPinned ? COL.accent : 'rgba(0,0,0,0.55)',
                  color: isPinned ? '#06241b' : COL.text,
                  opacity: isPinned ? 1 : undefined,
                }}
                aria-label={isPinned ? 'Sabitlemeyi kaldır' : 'Profile sabitle'}
                title={isPinned ? 'Sabitlemeyi kaldır' : 'Profile sabitle'}
              >
                <Pin className="h-3 w-3" strokeWidth={2.5} />
              </button>

              <div className="relative aspect-4/3">
                {item.skin.imageUrl !== '' ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.skin.imageUrl} alt="" className="h-full w-full object-contain p-3 transition-transform group-hover:scale-105" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <Package className="h-6 w-6" style={{ color: COL.textXLo }} />
                  </div>
                )}
              </div>
              <div className="border-t px-2 py-1.5" style={{ borderColor: COL.border }}>
                <div className="truncate text-[10px] uppercase tracking-wider" style={{ color: tint }}>
                  {item.skin.weapon}
                </div>
                <div className="flex items-center justify-between gap-1">
                  <div className="truncate text-[11px] font-medium" style={{ color: COL.textHi }}>
                    {item.skin.name}
                  </div>
                  <div className="shrink-0 text-[10px] font-semibold tabular-nums" style={{ color: COL.accent }}>
                    {formatUsd(item.skin.priceCC)}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ─── History tab ───────────────────────────────────────────────────── */

const GAME_LABEL: Record<string, string> = {
  'case-opening': 'Case',
  crash: 'Crash',
  mines: 'Mines',
  tower: 'Tower',
  dice: 'Dice',
  plinko: 'Plinko',
  roulette: 'Roulette',
  coinflip: 'Coinflip',
  lava: 'Lava',
};

function HistoryTab() {
  const history = useWallet((s) => s.history);
  const [gameFilter, setGameFilter] = useState<string>('all');

  const games = useMemo(() => {
    const set = new Set<string>();
    history.forEach((h) => set.add(h.gameType));
    return Array.from(set);
  }, [history]);

  const filtered = useMemo(() => {
    return gameFilter === 'all' ? history : history.filter((h) => h.gameType === gameFilter);
  }, [history, gameFilter]);

  if (history.length === 0) {
    return (
      <section className="rounded-xl border px-6 py-12 text-center" style={{
        borderColor: COL.border, background: COL.surface,
      }}>
        <div className="text-[13px]" style={{ color: COL.textLo }}>
          Henüz oyun geçmişi yok.
        </div>
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-xl border" style={{
      borderColor: COL.border, background: COL.surface,
    }}>
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3" style={{ borderColor: COL.border }}>
        <FilterChip active={gameFilter === 'all'} onClick={() => setGameFilter('all')}>
          Tümü <span className="ml-1 tabular-nums" style={{ color: COL.textXLo }}>{history.length}</span>
        </FilterChip>
        {games.map((g) => (
          <FilterChip key={g} active={gameFilter === g} onClick={() => setGameFilter(g)}>
            {GAME_LABEL[g] ?? g}
          </FilterChip>
        ))}
      </div>

      <div className="divide-y" style={{ borderColor: COL.border }}>
        {filtered.slice(0, 50).map((h) => {
          const bet = BigInt(h.costCC);
          const payout = BigInt(h.wonSkinPriceCC);
          const net = payout - bet;
          const positive = net > 0n;
          const tint = RARITY_COLOR[h.wonSkinRarity] ?? COL.borderHi;
          return (
            <div key={`${h.gameType}-${h.roundId}`} className="flex items-center gap-3 px-4 py-2.5">
              <span
                className="h-9 w-1 shrink-0 rounded-full"
                style={{ background: tint }}
              />
              <span className="inline-flex h-9 shrink-0 items-center rounded-md border px-2 text-[10px] font-semibold uppercase tracking-widest" style={{
                borderColor: COL.border, background: COL.surface2, color: COL.text,
              }}>
                {GAME_LABEL[h.gameType] ?? h.gameType}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium" style={{ color: COL.textHi }}>
                  {h.wonSkinName}
                </div>
                <div className="truncate text-[11px]" style={{ color: COL.textLo }}>
                  {h.caseName ?? `Bahis: ${formatUsd(bet)}`}
                </div>
              </div>
              <span className="shrink-0 text-right text-[13px] font-semibold tabular-nums" style={{
                color: positive ? COL.accent : COL.text,
              }}>
                {positive ? '+' : ''}{formatUsd(net)}
              </span>
              <span className="w-12 shrink-0 text-right text-[11px] tabular-nums" style={{ color: COL.textXLo }}>
                {relativeTime(h.endedAt)}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function FilterChip({ active, onClick, children }: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-7 items-center whitespace-nowrap rounded-md border px-2.5 text-[11px] font-semibold transition-colors"
      style={{
        borderColor: active ? COL.accent : COL.border,
        background: active ? COL.accentDim : 'transparent',
        color: active ? COL.accent : COL.text,
      }}
    >
      {children}
    </button>
  );
}

/* ─── Settings tab ──────────────────────────────────────────────────── */

function SettingsTab() {
  return (
    <div className="grid gap-3">
      <IdentityBar />
      <TradeUrlRow />
      <Preferences />
    </div>
  );
}

function IdentityBar() {
  const { user } = useUser();
  const [steamLinked, setSteamLinked] = useState(false);

  useEffect(() => {
    try {
      setSteamLinked(localStorage.getItem('crazycase.steamLinked') === '1');
    } catch { /* no-op */ }
  }, []);

  const email = user?.primaryEmailAddress?.emailAddress;
  const twoFa = user?.twoFactorEnabled === true;

  return (
    <section className="rounded-xl border" style={{ borderColor: COL.border, background: COL.surface }}>
      <div className="border-b px-5 py-3" style={{ borderColor: COL.border }}>
        <h2 className="text-[14px] font-semibold" style={{ color: COL.textHi }}>
          Hesap
        </h2>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
        <Chip label="Steam" value={steamLinked ? 'Bağlı' : 'Bağlı değil'} ok={steamLinked} />
        <Chip label="E-posta" value={email !== undefined ? maskEmail(email) : '—'} ok={email !== undefined} />
        <Chip label="2FA" value={twoFa ? 'Aktif' : 'Kapalı'} ok={twoFa} />
      </div>
    </section>
  );
}

function Chip({ label, value, ok }: { label: string; value: string; ok: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span
        className="inline-block h-1.5 w-1.5 rounded-full"
        style={{ background: ok ? COL.accent : COL.textXLo }}
      />
      <span className="text-[11px] font-medium uppercase tracking-widest" style={{ color: COL.textXLo }}>
        {label}
      </span>
      <span className="text-[12px]" style={{ color: COL.text }}>
        {value}
      </span>
    </div>
  );
}

function TradeUrlRow() {
  const [url, setUrl] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('crazycase.steamTradeUrl');
      if (stored !== null) {
        setUrl(stored);
        setSaved(true);
      }
    } catch { /* no-op */ }
  }, []);

  const valid = /^https:\/\/steamcommunity\.com\/tradeoffer\/new\/\?partner=\d+&token=[A-Za-z0-9_-]+$/.test(url);

  const handleSave = () => {
    if (!valid) return;
    try {
      localStorage.setItem('crazycase.steamTradeUrl', url);
      setSaved(true);
    } catch { /* no-op */ }
  };

  return (
    <section className="rounded-xl border px-5 py-4" style={{
      borderColor: COL.border, background: COL.surface,
    }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-[14px] font-semibold" style={{ color: COL.textHi }}>
            Steam Trade URL
          </h2>
          {saved && (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold" style={{ color: COL.accent }}>
              <Check className="h-3 w-3" strokeWidth={3} /> Kayıtlı
            </span>
          )}
        </div>
        <a
          href="https://steamcommunity.com/my/tradeoffers/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[11px] transition-colors hover:text-white"
          style={{ color: COL.textLo }}
        >
          Trade URL'ini bul
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
      <div className="mt-3 flex gap-2">
        <input
          type="text"
          value={url}
          onChange={(e) => { setUrl(e.target.value); setSaved(false); }}
          placeholder="https://steamcommunity.com/tradeoffer/new/?partner=...&token=..."
          className="h-9 flex-1 rounded-md border bg-transparent px-3 font-mono text-[11px] outline-none focus:border-white/30"
          style={{ borderColor: COL.border, color: COL.text }}
        />
        <button
          type="button"
          onClick={handleSave}
          disabled={!valid || saved}
          className="h-9 rounded-md px-4 text-[12px] font-semibold transition-colors hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
          style={{ background: COL.accent, color: '#06241b' }}
        >
          Kaydet
        </button>
      </div>
    </section>
  );
}

function Preferences() {
  const [sound, setSound] = useState(true);
  const [leaderboard, setLeaderboard] = useState(true);

  useEffect(() => {
    try {
      const s = localStorage.getItem('crazycase.pref.sound');
      const lb = localStorage.getItem('crazycase.pref.leaderboard');
      if (s !== null) setSound(s === '1');
      if (lb !== null) setLeaderboard(lb === '1');
    } catch { /* no-op */ }
  }, []);

  const persist = (key: string, val: boolean) => {
    try { localStorage.setItem(key, val ? '1' : '0'); } catch { /* no-op */ }
  };

  return (
    <section className="rounded-xl border" style={{ borderColor: COL.border, background: COL.surface }}>
      <div className="border-b px-5 py-3" style={{ borderColor: COL.border }}>
        <h2 className="text-[14px] font-semibold" style={{ color: COL.textHi }}>
          Tercihler
        </h2>
      </div>
      <div className="flex flex-col">
        <ToggleRow
          label="Ses efektleri"
          value={sound}
          onChange={(v) => { setSound(v); persist('crazycase.pref.sound', v); }}
        />
        <div className="h-px" style={{ background: COL.border }} />
        <ToggleRow
          label="Liderlik tablosunda görün"
          value={leaderboard}
          onChange={(v) => { setLeaderboard(v); persist('crazycase.pref.leaderboard', v); }}
        />
      </div>
    </section>
  );
}

function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!value)}
      className="flex items-center justify-between px-5 py-3 text-left transition-colors hover:bg-white/2"
    >
      <span className="text-[13px]" style={{ color: COL.text }}>{label}</span>
      <span
        className="relative inline-block h-5 w-9 rounded-full transition-colors"
        style={{ background: value ? COL.accent : 'rgba(255,255,255,0.08)' }}
      >
        <span
          className="absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all"
          style={{ left: value ? '18px' : '2px' }}
        />
      </span>
    </button>
  );
}

/* ─── Footer ────────────────────────────────────────────────────────── */

function Footer() {
  const { signOut } = useClerk();
  const { user } = useUser();
  const [copied, setCopied] = useState(false);

  const profileUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/u/${user?.username ?? user?.id ?? ''}`
    : '';

  const copyProfile = async () => {
    if (profileUrl === '') return;
    try {
      await navigator.clipboard.writeText(profileUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* no-op */ }
  };

  return (
    <section className="flex flex-wrap items-center justify-between gap-3 pt-2">
      <button
        type="button"
        onClick={copyProfile}
        className="inline-flex items-center gap-1.5 text-[12px] font-medium transition-colors hover:text-white"
        style={{ color: COL.textLo }}
      >
        {copied
          ? <Check className="h-3.5 w-3.5" style={{ color: COL.accent }} strokeWidth={3} />
          : <Copy className="h-3.5 w-3.5" />
        }
        {copied ? 'Link kopyalandı' : 'Profil linkini kopyala'}
      </button>
      <button
        type="button"
        onClick={() => signOut({ redirectUrl: '/' })}
        className="inline-flex items-center gap-1.5 text-[12px] font-medium transition-colors hover:text-white"
        style={{ color: COL.textLo }}
      >
        <LogOut className="h-3.5 w-3.5" />
        Çıkış yap
      </button>
    </section>
  );
}

/* ─── Main view ─────────────────────────────────────────────────────── */

export function ProfileView() {
  const [mounted, setMounted] = useState(false);
  const [tab, setTab] = useState<TabKey>('overview');
  const initialiseProfile = useProfile((s) => s.initialise);
  const initialiseWallet = useWallet((s) => s.initialiseIfNeeded);
  const summary = useProfileSummary();
  const inventory = useWallet((s) => s.inventory);
  const history = useWallet((s) => s.history);
  const pinnedId = useProfile((s) => s.pinnedInstanceId);

  useEffect(() => {
    initialiseProfile();
    initialiseWallet();
    setMounted(true);
  }, [initialiseProfile, initialiseWallet]);

  const pinned: InventoryItem | null = useMemo(() => {
    if (pinnedId === null) {
      const top = [...inventory].sort((a, b) => Number(b.skin.priceCC - a.skin.priceCC))[0];
      return top ?? null;
    }
    return inventory.find((i) => i.instanceId === pinnedId) ?? null;
  }, [inventory, pinnedId]);

  const biggestWinEntry: HistoryEntry | null = useMemo(() => {
    let best: HistoryEntry | null = null;
    let bestNet = 0n;
    for (const h of history) {
      const net = BigInt(h.wonSkinPriceCC) - BigInt(h.costCC);
      if (net > bestNet) { bestNet = net; best = h; }
    }
    return best;
  }, [history]);

  if (!mounted) {
    return (
      <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-3 px-4 pb-12 pt-4 sm:px-6">
        <div className="h-[320px] rounded-2xl" style={{ background: COL.surface }} />
        <div className="h-10 rounded-xl" style={{ background: COL.surface }} />
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="h-[72px] rounded-xl" style={{ background: COL.surface }} />
          <div className="h-[72px] rounded-xl" style={{ background: COL.surface }} />
          <div className="h-[72px] rounded-xl" style={{ background: COL.surface }} />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-3 px-4 pb-12 pt-4 sm:px-6">
      <Hero
        pinned={pinned}
        level={summary.level}
        xpIntoLevel={summary.xpIntoLevel}
        xpForNextLevel={summary.xpForNextLevel}
        wageredCC={summary.totalWageredCC}
      />
      <StatStrip
        rounds={summary.totalRounds}
        wageredCC={summary.totalWageredCC}
        biggestWin={summary.biggestWinCC}
        biggestWinSkin={biggestWinEntry}
      />
      <TabBar
        tab={tab}
        setTab={setTab}
        inventoryCount={inventory.length}
        historyCount={history.length}
      />
      {tab === 'overview' && <OverviewTab achievements={summary.achievements} />}
      {tab === 'inventory' && <InventoryTab />}
      {tab === 'history' && <HistoryTab />}
      {tab === 'settings' && <SettingsTab />}
      <Footer />
    </div>
  );
}
