'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { ChevronDown, Crown, Medal, Trophy } from 'lucide-react';
import { useRewards } from '@/lib/rewards-store';
import {
  RACES,
  generateLeaderboard,
  prizeForRank,
  raceEndsAt,
  racePeriodSeed,
  selfPosition,
  type LeaderRow,
  type RaceType,
} from '@/lib/leaderboards-store';
import { formatUsd as formatUsdBigInt } from '@/lib/format';

/** Wrap formatUsd so leaderboard rows (number CC) can use it directly. */
function formatUsd(cc: number): string {
  return formatUsdBigInt(BigInt(Math.floor(cc)));
}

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
  gold:       '#fbbf24',
  silver:     '#cbd5e1',
  bronze:     '#c2853c',
} as const;

function msToHMS(ms: number): string {
  if (ms <= 0) return '00:00:00';
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function msToDHMS(ms: number): string {
  if (ms <= 0) return '0g 00:00:00';
  const days = Math.floor(ms / (24 * 3600 * 1000));
  const rem = ms - days * 24 * 3600 * 1000;
  return `${days}g ${msToHMS(rem)}`;
}

function shortName(n: string): string {
  return n.length > 16 ? `${n.slice(0, 16)}…` : n;
}

/* ─── Hero ───────────────────────────────────────────────────────────── */

function Hero({
  raceType, pool, topN, endsIn,
}: {
  raceType: RaceType;
  pool: number;
  topN: number;
  endsIn: number;
}) {
  const label = RACES[raceType].label;
  return (
    <section className="relative overflow-hidden rounded-2xl border" style={{
      borderColor: COL.border, background: COL.surface, minHeight: 240,
    }}>
      <Image
        src="/scenes/leaderboards-hero.jpg"
        alt=""
        aria-hidden
        fill
        priority
        sizes="(max-width: 1280px) 100vw, 1180px"
        className="object-cover"
        style={{ opacity: 0.45, objectPosition: 'right center' }}
      />
      <div className="absolute inset-0" style={{
        background: 'linear-gradient(90deg, rgba(19,22,28,0.96) 0%, rgba(19,22,28,0.75) 45%, rgba(19,22,28,0.25) 100%)',
      }} />

      <div className="relative z-10 grid h-full min-h-[240px] gap-5 px-8 py-9 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-10">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: COL.accent }}>
            {label} Yarış
          </div>
          <h1 className="mt-1 text-[36px] font-semibold leading-[1.05] tracking-tight sm:text-[44px]" style={{ color: COL.textHi }}>
            {formatUsd(pool)} ödül havuzu
          </h1>
          <p className="mt-2 text-[14px]" style={{ color: COL.text }}>
            Top {topN} sıradaki herkes pay alır. Her bahis sıralamaya sayılır.
          </p>
        </div>
        <div className="rounded-xl border px-5 py-4" style={{
          borderColor: COL.border, background: 'rgba(15,18,23,0.85)',
        }}>
          <div className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
            Kalan süre
          </div>
          <div className="mt-1 text-[28px] font-semibold leading-none tabular-nums" style={{ color: COL.textHi }}>
            {raceType === 'daily' ? msToHMS(endsIn) : msToDHMS(endsIn)}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ─── Tabs ───────────────────────────────────────────────────────────── */

function RaceTabs({ active, onChange }: { active: RaceType; onChange: (t: RaceType) => void }) {
  return (
    <div className="flex gap-1.5 rounded-lg border p-1" style={{
      borderColor: COL.border, background: COL.surface,
    }}>
      {(['daily', 'weekly', 'monthly'] as const).map((t) => {
        const cfg = RACES[t];
        const isActive = t === active;
        return (
          <button
            key={t}
            type="button"
            onClick={() => onChange(t)}
            className="flex-1 rounded-md px-4 py-2 text-[13px] font-semibold transition-colors"
            style={{
              background: isActive ? COL.accentDim : 'transparent',
              color: isActive ? COL.accent : COL.textLo,
            }}
          >
            {cfg.label}{' '}
            <span className="ml-1 text-[11px] tabular-nums" style={{ color: COL.textXLo }}>
              · {formatUsd(cfg.poolCC)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ─── Podium ─────────────────────────────────────────────────────────── */

function Podium({ rows }: { rows: LeaderRow[] }) {
  if (rows.length < 3) return null;
  const top3 = [rows[1]!, rows[0]!, rows[2]!]; // visual order: 2 - 1 - 3
  const metas = [
    { rank: 2, color: COL.silver, Icon: Medal, height: 168 },
    { rank: 1, color: COL.gold,   Icon: Crown, height: 200 },
    { rank: 3, color: COL.bronze, Icon: Medal, height: 144 },
  ];

  return (
    <div className="grid grid-cols-3 gap-3">
      {top3.map((row, i) => {
        const meta = metas[i]!;
        const Icon = meta.Icon;
        return (
          <div
            key={row.name + row.rank}
            className="flex flex-col items-stretch overflow-hidden rounded-xl border"
            style={{
              borderColor: COL.border,
              background: COL.surface,
              minHeight: meta.height,
            }}
          >
            <div className="flex items-center justify-between border-b px-3 py-2" style={{ borderColor: COL.border }}>
              <span className="text-[14px] font-semibold tabular-nums" style={{ color: meta.color }}>
                #{meta.rank}
              </span>
              <Icon className="h-4 w-4" style={{ color: meta.color }} />
            </div>
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-4">
              <div
                className="flex h-12 w-12 items-center justify-center rounded-full text-[16px] font-semibold"
                style={{ background: row.avatarColor, color: '#0f172a' }}
              >
                {row.name.slice(0, 1)}
              </div>
              <div className="text-center text-[13px] font-semibold" style={{ color: COL.textHi }}>
                {shortName(row.name)}
              </div>
              <div className="text-[11px] tabular-nums" style={{ color: COL.textLo }}>
                {formatUsd(row.scoreCC)} bahis
              </div>
            </div>
            <div className="border-t px-3 py-2 text-center" style={{ borderColor: COL.border }}>
              <div className="text-[10px] font-medium uppercase tracking-widest" style={{ color: COL.textXLo }}>
                Ödül
              </div>
              <div className="text-[14px] font-semibold tabular-nums" style={{ color: meta.color }}>
                {formatUsd(row.prizeCC)}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ─── Prize breakdown — collapsible ──────────────────────────────────── */

function PrizeBreakdown({ race }: { race: typeof RACES[RaceType] }) {
  const [open, setOpen] = useState(false);
  const tiers = [
    { range: '#1',          count: 1,                  prize: prizeForRank(1, race) },
    { range: '#2',          count: 1,                  prize: prizeForRank(2, race) },
    { range: '#3',          count: 1,                  prize: prizeForRank(3, race) },
    { range: '#4 – #10',    count: 7,                  prize: prizeForRank(4, race) },
    { range: '#11 – #25',   count: 15,                 prize: prizeForRank(11, race) },
    { range: '#26 – #50',   count: 25,                 prize: prizeForRank(26, race) },
    { range: '#51 – #100',  count: 50,                 prize: prizeForRank(51, race) },
  ];
  if (race.topN > 100) {
    tiers.push({ range: `#101 – #${race.topN}`, count: race.topN - 100, prize: prizeForRank(101, race) });
  }

  return (
    <div className="rounded-xl border" style={{ borderColor: COL.border, background: COL.surface }}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between px-5 py-4 text-left"
      >
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
            Ödül dağılımı
          </div>
          <div className="mt-0.5 text-[14px] font-semibold" style={{ color: COL.textHi }}>
            Top {race.topN} pay alır · {formatUsd(race.poolCC)} toplam
          </div>
        </div>
        <ChevronDown
          className="h-4 w-4 transition-transform"
          style={{ color: COL.textLo, transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}
        />
      </button>
      {open && (
        <div className="border-t" style={{ borderColor: COL.border }}>
          {tiers.map((t, i) => (
            <div
              key={i}
              className="grid items-center gap-3 px-5 py-2.5"
              style={{
                gridTemplateColumns: 'minmax(0,1fr) 80px 140px',
                borderTop: i > 0 ? `1px solid ${COL.border}` : 'none',
              }}
            >
              <span className="text-[13px] font-medium tabular-nums" style={{ color: COL.textHi }}>
                {t.range}
              </span>
              <span className="text-right text-[12px] tabular-nums" style={{ color: COL.textLo }}>
                {t.count} kişi
              </span>
              <span className="text-right text-[13px] font-semibold tabular-nums" style={{ color: COL.accent }}>
                {formatUsd(t.prize)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ─── Leaderboard table ─────────────────────────────────────────────── */

function LeaderTable({
  rows,
  selfRank,
}: {
  rows: LeaderRow[];
  selfRank: number | null;
}) {
  // Skip the top 3 (already in podium)
  const tableRows = rows.slice(3);

  return (
    <div className="overflow-hidden rounded-xl border" style={{ borderColor: COL.border, background: COL.surface }}>
      <div
        className="grid items-center gap-3 border-b px-5 py-3"
        style={{
          gridTemplateColumns: '52px minmax(0,1fr) 140px 140px',
          borderColor: COL.border,
          background: COL.surface2,
        }}
      >
        <span className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
          Sıra
        </span>
        <span className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
          Oyuncu
        </span>
        <span className="text-right text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
          Bahis
        </span>
        <span className="text-right text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
          Ödül
        </span>
      </div>

      <div className="max-h-[640px] overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
        {tableRows.map((row) => {
          const isSelf = selfRank === row.rank;
          return (
            <div
              key={row.name + row.rank}
              className="grid items-center gap-3 border-b px-5 py-2.5 transition-colors hover:bg-white/[0.02]"
              style={{
                gridTemplateColumns: '52px minmax(0,1fr) 140px 140px',
                borderColor: COL.border,
                background: isSelf ? COL.accentDim : 'transparent',
              }}
            >
              <span className="text-[13px] font-medium tabular-nums" style={{
                color: row.rank <= 10 ? COL.textHi : COL.textLo,
              }}>
                #{row.rank}
              </span>
              <div className="flex min-w-0 items-center gap-2.5">
                <div
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold"
                  style={{ background: row.avatarColor, color: '#0f172a' }}
                >
                  {row.name.slice(0, 1)}
                </div>
                <span className="truncate text-[13px] font-medium" style={{ color: COL.textHi }}>
                  {row.name}
                </span>
              </div>
              <span className="text-right text-[13px] font-medium tabular-nums" style={{ color: COL.text }}>
                {formatUsd(row.scoreCC)}
              </span>
              <span className="text-right text-[13px] font-semibold tabular-nums" style={{
                color: row.prizeCC > 0 ? COL.accent : COL.textXLo,
              }}>
                {row.prizeCC > 0 ? formatUsd(row.prizeCC) : '—'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─── Sticky self row ────────────────────────────────────────────────── */

function SelfRow({
  rank, scoreCC, prizeCC, topN,
}: {
  rank: number; scoreCC: number; prizeCC: number; topN: number;
}) {
  const inTop = rank <= topN;
  return (
    <div className="sticky bottom-3 z-20">
      <div
        className="grid items-center gap-3 rounded-xl border px-5 py-3 shadow-lg backdrop-blur-sm"
        style={{
          gridTemplateColumns: '52px minmax(0,1fr) 140px 140px',
          borderColor: COL.accent,
          background: 'rgba(19,22,28,0.96)',
        }}
      >
        <span className="text-[14px] font-semibold tabular-nums" style={{ color: COL.accent }}>
          #{rank}
        </span>
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold"
            style={{ background: COL.accent, color: '#06241b' }}
          >
            S
          </div>
          <span className="truncate text-[13px] font-semibold" style={{ color: COL.textHi }}>
            Sen
          </span>
        </div>
        <span className="text-right text-[13px] font-semibold tabular-nums" style={{ color: COL.text }}>
          {formatUsd(scoreCC)}
        </span>
        <span className="text-right text-[13px] font-semibold tabular-nums" style={{
          color: inTop ? COL.accent : COL.textXLo,
        }}>
          {inTop ? formatUsd(prizeCC) : `Top ${topN} dışı`}
        </span>
      </div>
    </div>
  );
}

/* ─── Main view ──────────────────────────────────────────────────────── */

export function LeaderboardView() {
  const [active, setActive] = useState<RaceType>('daily');
  const [, force] = useState(0);
  const wageredCC = useRewards((s) => s.lifetimeWageredCC);

  useEffect(() => {
    const t = setInterval(() => force((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const race = RACES[active];

  const rows = useMemo(() => {
    const seed = racePeriodSeed(active);
    return generateLeaderboard(race, seed);
  }, [race, active]);

  const wagered = useMemo(() => {
    try { return Number(BigInt(wageredCC)); } catch { return 0; }
  }, [wageredCC]);
  const self = useMemo(() => selfPosition(rows, wagered, race), [rows, wagered, race]);

  const endsIn = raceEndsAt(active) - Date.now();

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-4 px-4 pb-12 pt-4 sm:px-6">
      <Hero raceType={active} pool={race.poolCC} topN={race.topN} endsIn={endsIn} />
      <RaceTabs active={active} onChange={setActive} />
      <Podium rows={rows} />
      <PrizeBreakdown race={race} />
      <LeaderTable rows={rows} selfRank={self?.rank ?? null} />

      {self !== null ? (
        <SelfRow rank={self.rank} scoreCC={self.scoreCC} prizeCC={self.prizeCC} topN={race.topN} />
      ) : (
        <div className="rounded-lg border px-4 py-3 text-center text-[12px]" style={{
          borderColor: COL.border, background: COL.surface, color: COL.textLo,
        }}>
          <Trophy className="mr-1.5 inline-block h-3.5 w-3.5" style={{ color: COL.accent }} />
          Yarışa katılmak için bir bahis yap — her bahis sıralamana eklenir.
        </div>
      )}
    </div>
  );
}
