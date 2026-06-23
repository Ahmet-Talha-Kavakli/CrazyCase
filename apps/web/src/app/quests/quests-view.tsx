'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Gift, RefreshCw } from 'lucide-react';
import { useWallet } from '@/lib/store';
import { useBattlePass } from '@/lib/battle-pass-store';
import {
  WEEKLY_META,
  dailyResetMs,
  rewardLabel,
  useQuests,
  weeklyResetMs,
  type QuestInstance,
  type QuestReward,
} from '@/lib/quests-store';

const COL = {
  surface:    '#13161c',
  surface2:   '#0f1217',
  border:     'rgba(255,255,255,0.06)',
  textHi:     'rgba(255,255,255,0.96)',
  text:       'rgba(255,255,255,0.78)',
  textLo:     'rgba(255,255,255,0.5)',
  textXLo:    'rgba(255,255,255,0.36)',
  accent:     '#10b981',
  accentDim:  'rgba(16,185,129,0.18)',
  premium:    '#fbbf24',
  premiumDim: 'rgba(251,191,36,0.18)',
} as const;

function msToHMS(ms: number): string {
  if (ms <= 0) return '00:00:00';
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function msToDH(ms: number): string {
  if (ms <= 0) return '0g';
  const totalH = Math.floor(ms / (60 * 60 * 1000));
  const days = Math.floor(totalH / 24);
  const hours = totalH % 24;
  return `${days}g ${hours}s`;
}

/* ─── Single quest row — flat, no icons, single accent ─────────────── */

function QuestRow({
  quest,
  tone,
  onClaim,
  onReroll,
  canReroll,
}: {
  quest: QuestInstance;
  tone: 'free' | 'premium';
  onClaim: () => void;
  onReroll?: () => void;
  canReroll?: boolean;
}) {
  const toneColor = tone === 'premium' ? COL.premium : COL.accent;
  const completed = quest.progress >= quest.template.target;
  const pct = (quest.progress / quest.template.target) * 100;
  const primaryReward = quest.template.rewards.find((r) => r.kind !== 'xp') ?? quest.template.rewards[0]!;
  const xpReward = quest.template.rewards.find((r) => r.kind === 'xp');

  return (
    <div
      className="grid items-center gap-4 rounded-lg border px-4 py-3.5"
      style={{
        gridTemplateColumns: 'minmax(0,1fr) 160px 160px 110px',
        borderColor: completed && !quest.claimed ? toneColor : COL.border,
        background: COL.surface,
      }}
    >
      {/* Title + hint */}
      <div className="min-w-0">
        <div className="text-[14px] font-semibold leading-tight" style={{
          color: quest.claimed ? COL.textLo : COL.textHi,
          textDecoration: quest.claimed ? 'line-through' : 'none',
        }}>
          {quest.template.title}
        </div>
        <div className="mt-0.5 truncate text-[12px]" style={{ color: COL.textLo }}>
          {quest.template.hint}
        </div>
      </div>

      {/* Progress */}
      <div className="flex flex-col gap-1">
        <div className="flex justify-between text-[11px]">
          <span style={{ color: COL.textLo }}>
            {quest.progress.toLocaleString('tr-TR')} / {quest.template.target.toLocaleString('tr-TR')}
          </span>
          <span className="tabular-nums" style={{ color: COL.textLo }}>
            %{Math.floor(pct)}
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full" style={{ background: 'rgba(255,255,255,0.05)' }}>
          <div className="h-full rounded-full transition-[width] duration-500" style={{
            width: `${Math.min(100, pct)}%`,
            background: toneColor,
          }} />
        </div>
      </div>

      {/* Reward — compact text */}
      <div className="text-right text-[13px] tabular-nums" style={{ color: COL.text }}>
        <div className="font-semibold" style={{ color: COL.textHi }}>
          {rewardLabel(primaryReward)}
        </div>
        {xpReward !== undefined && (
          <div className="text-[11px]" style={{ color: COL.textLo }}>
            {rewardLabel(xpReward)}
          </div>
        )}
      </div>

      {/* Action */}
      <div className="flex items-center justify-end gap-2">
        {onReroll !== undefined && !quest.claimed && !completed && (
          <button
            type="button"
            onClick={onReroll}
            disabled={canReroll !== true}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors hover:border-white/30 disabled:cursor-not-allowed disabled:opacity-30"
            style={{ borderColor: COL.border, color: COL.textLo }}
            title={canReroll === true ? 'Görevi yenile' : 'Yenileme hakkı bitti'}
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        )}
        {quest.claimed ? (
          <span className="inline-flex h-8 items-center gap-1.5 text-[11px] font-semibold" style={{ color: COL.textLo }}>
            <Check className="h-3.5 w-3.5" style={{ color: COL.accent }} strokeWidth={2.5} />
            Alındı
          </span>
        ) : completed ? (
          <button
            type="button"
            onClick={onClaim}
            className="h-8 rounded-md px-3 text-[12px] font-semibold transition-colors hover:brightness-110 active:scale-[0.98]"
            style={{ background: toneColor, color: '#0f172a' }}
          >
            Topla
          </button>
        ) : quest.template.href !== undefined ? (
          <Link
            href={quest.template.href}
            className="inline-flex h-8 items-center gap-1 rounded-md border px-3 text-[12px] font-medium transition-colors hover:border-white/30"
            style={{ borderColor: COL.border, color: COL.text }}
          >
            Oyna
            <ArrowRight className="h-3 w-3" />
          </Link>
        ) : (
          <span className="text-[11px]" style={{ color: COL.textXLo }}>
            —
          </span>
        )}
      </div>
    </div>
  );
}

/* ─── Bonus chest row — slim ─────────────────────────────────────────── */

function DailyChestRow({
  completedCount,
  claimed,
  onClaim,
}: {
  completedCount: number;
  claimed: boolean;
  onClaim: () => void;
}) {
  const ready = completedCount >= 3;
  return (
    <div
      className="grid items-center gap-4 rounded-lg border px-4 py-3.5"
      style={{
        gridTemplateColumns: 'minmax(0,1fr) 160px 160px 110px',
        borderColor: ready && !claimed ? COL.accent : COL.border,
        background: ready && !claimed ? COL.accentDim : COL.surface,
      }}
    >
      <div className="min-w-0">
        <div className="text-[14px] font-semibold" style={{ color: COL.textHi }}>
          Bonus sandık
        </div>
        <div className="mt-0.5 text-[12px]" style={{ color: COL.textLo }}>
          3 günlük görevi tamamla, rastgele $0.50–$5.00 kazan
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <div className="flex justify-between text-[11px]">
          <span style={{ color: COL.textLo }}>
            {Math.min(3, completedCount)} / 3
          </span>
          <span style={{ color: COL.textLo }}>%{Math.floor((Math.min(3, completedCount) / 3) * 100)}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full" style={{ background: 'rgba(255,255,255,0.05)' }}>
          <div className="h-full rounded-full transition-[width] duration-500" style={{
            width: `${(Math.min(3, completedCount) / 3) * 100}%`,
            background: COL.accent,
          }} />
        </div>
      </div>
      <div className="text-right text-[13px]" style={{ color: COL.text }}>
        <div className="font-semibold" style={{ color: COL.textHi }}>$0.50–$5.00</div>
        <div className="text-[11px]" style={{ color: COL.textLo }}>rastgele</div>
      </div>
      <div className="flex items-center justify-end">
        {claimed ? (
          <span className="inline-flex h-8 items-center gap-1.5 text-[11px] font-semibold" style={{ color: COL.textLo }}>
            <Check className="h-3.5 w-3.5" style={{ color: COL.accent }} strokeWidth={2.5} />
            Açıldı
          </span>
        ) : ready ? (
          <button
            type="button"
            onClick={onClaim}
            className="h-8 rounded-md px-3 text-[12px] font-semibold transition-colors hover:brightness-110 active:scale-[0.98]"
            style={{ background: COL.accent, color: '#0f172a' }}
          >
            Aç
          </button>
        ) : (
          <span className="text-[11px]" style={{ color: COL.textXLo }}>Kilitli</span>
        )}
      </div>
    </div>
  );
}

/* ─── Meta row — same shape, premium tone ────────────────────────────── */

function MetaRow({ quest, onClaim }: { quest: QuestInstance; onClaim: () => void }) {
  const completed = quest.progress >= quest.template.target;
  const pct = (quest.progress / quest.template.target) * 100;
  return (
    <div
      className="grid items-center gap-4 rounded-lg border px-4 py-3.5"
      style={{
        gridTemplateColumns: 'minmax(0,1fr) 160px 160px 110px',
        borderColor: completed && !quest.claimed ? COL.premium : COL.border,
        background: completed && !quest.claimed ? COL.premiumDim : COL.surface,
      }}
    >
      <div className="min-w-0">
        <div className="text-[14px] font-semibold" style={{
          color: quest.claimed ? COL.textLo : COL.textHi,
          textDecoration: quest.claimed ? 'line-through' : 'none',
        }}>
          {quest.template.title} <span className="ml-1 text-[10px] font-bold uppercase tracking-widest" style={{ color: COL.premium }}>· Meta</span>
        </div>
        <div className="mt-0.5 text-[12px]" style={{ color: COL.textLo }}>
          {quest.template.hint}
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <div className="flex justify-between text-[11px]">
          <span style={{ color: COL.textLo }}>{quest.progress} / {quest.template.target}</span>
          <span style={{ color: COL.textLo }}>%{Math.floor(pct)}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full" style={{ background: 'rgba(255,255,255,0.05)' }}>
          <div className="h-full rounded-full transition-[width] duration-500" style={{
            width: `${Math.min(100, pct)}%`,
            background: COL.premium,
          }} />
        </div>
      </div>
      <div className="text-right text-[13px]" style={{ color: COL.text }}>
        <div className="font-semibold" style={{ color: COL.textHi }}>$50 + Anahtar</div>
        <div className="text-[11px]" style={{ color: COL.textLo }}>+5.000 XP</div>
      </div>
      <div className="flex items-center justify-end">
        {quest.claimed ? (
          <span className="inline-flex h-8 items-center gap-1.5 text-[11px] font-semibold" style={{ color: COL.textLo }}>
            <Check className="h-3.5 w-3.5" style={{ color: COL.premium }} strokeWidth={2.5} />
            Alındı
          </span>
        ) : completed ? (
          <button
            type="button"
            onClick={onClaim}
            className="h-8 rounded-md px-3 text-[12px] font-semibold transition-colors hover:brightness-110 active:scale-[0.98]"
            style={{ background: COL.premium, color: '#0f172a' }}
          >
            Aç
          </button>
        ) : (
          <span className="text-[11px]" style={{ color: COL.textXLo }}>
            {quest.template.target - quest.progress} kaldı
          </span>
        )}
      </div>
    </div>
  );
}

/* ─── Claim flash ────────────────────────────────────────────────────── */

function ClaimFlash({
  rewards, title, tone, onDone,
}: {
  rewards: QuestReward[];
  title: string;
  tone: 'free' | 'premium';
  onDone: () => void;
}) {
  // Stabilise onDone in a ref so the timeout doesn't get reset on every
  // parent re-render (the page re-renders every second for timers, which
  // would otherwise leak the overlay forever).
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; }, [onDone]);
  useEffect(() => {
    const t = setTimeout(() => onDoneRef.current(), 2000);
    return () => clearTimeout(t);
  }, []);
  const toneColor = tone === 'premium' ? COL.premium : COL.accent;
  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="rounded-xl border px-7 py-6 text-center" style={{
        borderColor: COL.border, background: COL.surface,
        animation: 'questFlashPop 260ms cubic-bezier(0.34,1.56,0.64,1)',
      }}>
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full" style={{
          background: `${toneColor}22`, color: toneColor,
        }}>
          <Gift className="h-5 w-5" />
        </div>
        <div className="mt-2 text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textLo }}>
          {title}
        </div>
        <div className="mt-1 flex flex-col items-center gap-0.5">
          {rewards.map((r, i) => (
            <div key={i} className="text-[17px] font-semibold tabular-nums" style={{
              color: r.kind === 'xp' ? COL.textHi : toneColor,
            }}>
              +{rewardLabel(r)}
            </div>
          ))}
        </div>
      </div>
      <style jsx>{`
        @keyframes questFlashPop {
          0%   { transform: scale(0.85); opacity: 0; }
          100% { transform: scale(1); opacity: 1; }
        }
      `}</style>
    </div>
  );
}

/* ─── Dev faker — hidden behind a small inline link ──────────────────── */

function DevFaker() {
  const progressQuest = useQuests((s) => s.progressQuest);
  return (
    <button
      type="button"
      onClick={() => {
        progressQuest('login', 99);
        progressQuest('wager', 99999);
        progressQuest('variety', 99);
        progressQuest('open_case', 99);
        progressQuest('case_battle', 99);
        progressQuest('big_bet', 99999);
        for (const g of ['crash', 'mines', 'dice', 'tower', 'plinko']) {
          progressQuest('play_game', 99, { game: g });
          progressQuest('multiplier', 99, { game: g });
        }
      }}
      className="text-[10px] underline-offset-2 hover:underline"
      style={{ color: COL.textXLo }}
    >
      [test: tümünü tamamla]
    </button>
  );
}

/* ─── Main view ──────────────────────────────────────────────────────── */

export function QuestsView() {
  const refresh = useQuests((s) => s.refresh);
  const daily = useQuests((s) => s.daily);
  const weekly = useQuests((s) => s.weekly);
  const meta = useQuests((s) => s.meta);
  const dailyChestClaimed = useQuests((s) => s.dailyChestClaimed);
  const rerollUsed = useQuests((s) => s.rerollUsed);
  const claimDaily = useQuests((s) => s.claimDaily);
  const claimWeekly = useQuests((s) => s.claimWeekly);
  const claimMeta = useQuests((s) => s.claimMeta);
  const claimDailyChest = useQuests((s) => s.claimDailyChest);
  const reroll = useQuests((s) => s.reroll);

  const credit = useWallet((s) => s.credit);
  const initialise = useWallet((s) => s.initialiseIfNeeded);
  const addXp = useBattlePass((s) => s.addXp);

  const [flash, setFlash] = useState<{ rewards: QuestReward[]; title: string; tone: 'free' | 'premium' } | null>(null);
  const [, force] = useState(0);

  useEffect(() => {
    initialise();
    refresh();
    const t = setInterval(() => force((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [initialise, refresh]);

  const applyRewards = (rewards: QuestReward[]) => {
    for (const r of rewards) {
      if (r.kind === 'cc') credit(BigInt(r.amount));
      else if (r.kind === 'xp') addXp(r.amount);
    }
  };

  const onClaimDaily = (idx: number) => {
    const result = claimDaily(idx);
    if (result === null) return;
    applyRewards(result.rewards);
    setFlash({ rewards: result.rewards, title: 'Görev tamamlandı', tone: 'free' });
  };
  const onClaimWeekly = (idx: number) => {
    const result = claimWeekly(idx);
    if (result === null) return;
    applyRewards(result.rewards);
    setFlash({ rewards: result.rewards, title: 'Haftalık tamamlandı', tone: 'premium' });
  };
  const onClaimMeta = () => {
    const result = claimMeta();
    if (result === null) return;
    applyRewards(result.rewards);
    setFlash({ rewards: result.rewards, title: 'Meta sandık açıldı', tone: 'premium' });
  };
  const onClaimChest = () => {
    const result = claimDailyChest();
    if (result === null) return;
    credit(BigInt(result.ccBonus));
    setFlash({ rewards: [{ kind: 'cc', amount: result.ccBonus }], title: 'Bonus sandık', tone: 'free' });
  };

  const dailyDone = daily.filter((q) => q.claimed).length;
  const weeklyDone = weekly.filter((q) => q.claimed).length;

  return (
    <div className="mx-auto flex w-full max-w-[980px] flex-col gap-6 px-4 pb-12 pt-6 sm:px-6">
      {/* Page header — simple, single line */}
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-[28px] font-semibold tracking-tight" style={{ color: COL.textHi }}>
          Görevler
        </h1>
        <DevFaker />
      </div>

      {/* Daily section */}
      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <div className="flex items-baseline gap-2">
            <h2 className="text-[15px] font-semibold" style={{ color: COL.textHi }}>
              Günlük
            </h2>
            <span className="text-[12px] tabular-nums" style={{ color: COL.textLo }}>
              {dailyDone} / {daily.length}
            </span>
          </div>
          <div className="text-[11px] tabular-nums" style={{ color: COL.textLo }}>
            Yenilenme: <span style={{ color: COL.accent }}>{msToHMS(dailyResetMs())}</span>
          </div>
        </div>

        {daily.length === 0 ? (
          <div className="rounded-lg border px-4 py-6 text-center text-[12px]" style={{
            borderColor: COL.border, background: COL.surface, color: COL.textLo,
          }}>
            Görevler hazırlanıyor…
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {daily.map((q, i) => (
              <QuestRow
                key={q.template.id + q.rolledAt}
                quest={q}
                tone="free"
                onClaim={() => onClaimDaily(i)}
                onReroll={() => reroll(i)}
                canReroll={!rerollUsed}
              />
            ))}
            <DailyChestRow
              completedCount={dailyDone}
              claimed={dailyChestClaimed}
              onClaim={onClaimChest}
            />
          </div>
        )}
      </section>

      {/* Weekly section */}
      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <div className="flex items-baseline gap-2">
            <h2 className="text-[15px] font-semibold" style={{ color: COL.textHi }}>
              Haftalık
            </h2>
            <span className="text-[12px] tabular-nums" style={{ color: COL.textLo }}>
              {weeklyDone} / {weekly.length}
            </span>
          </div>
          <div className="text-[11px] tabular-nums" style={{ color: COL.textLo }}>
            Yenilenme: <span style={{ color: COL.premium }}>{msToDH(weeklyResetMs())}</span>
          </div>
        </div>

        {weekly.length === 0 ? (
          <div className="rounded-lg border px-4 py-6 text-center text-[12px]" style={{
            borderColor: COL.border, background: COL.surface, color: COL.textLo,
          }}>
            Haftalık görevler hazırlanıyor…
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {weekly.map((q, i) => (
              <QuestRow
                key={q.template.id + q.rolledAt}
                quest={q}
                tone="premium"
                onClaim={() => onClaimWeekly(i)}
              />
            ))}
            {meta !== null && <MetaRow quest={meta} onClaim={onClaimMeta} />}
          </div>
        )}
      </section>

      {/* Suppress unused */}
      <span style={{ display: 'none' }}>{WEEKLY_META.target}</span>

      {flash !== null && (
        <ClaimFlash
          rewards={flash.rewards}
          title={flash.title}
          tone={flash.tone}
          onDone={() => setFlash(null)}
        />
      )}
    </div>
  );
}
