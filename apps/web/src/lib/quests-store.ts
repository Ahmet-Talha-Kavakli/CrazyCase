'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/* ─── Types ──────────────────────────────────────────────────────────── */

export type QuestKind =
  | 'wager'      // wager X CC total (any game)
  | 'play_game'  // play X rounds in a specific game
  | 'variety'   // play N different game types
  | 'multiplier' // hit Nx multiplier in a game
  | 'login'      // login N days in a row
  | 'open_case'  // open N cases
  | 'case_battle' // join/win N case battles
  | 'big_bet';   // place a bet ≥ N CC

export type QuestRewardKind = 'cc' | 'free_spin' | 'case_key' | 'xp';

export interface QuestReward {
  kind: QuestRewardKind;
  amount: number;
}

/** A single quest template — instantiated each daily/weekly cycle. */
export interface QuestTemplate {
  id: string;
  kind: QuestKind;
  title: string;
  /** Short body line shown under the title. */
  hint: string;
  /** Target progress value. */
  target: number;
  /** Game key when kind=play_game or multiplier. */
  game?: string;
  /** Rewards granted on completion. Always includes XP. */
  rewards: QuestReward[];
  difficulty: 'kolay' | 'orta' | 'zor';
  /** If true, this quest is always selected for the daily set. */
  trivial?: boolean;
  /** Deep link to the game page. */
  href?: string;
}

/** An active quest instance — template + current progress. */
export interface QuestInstance {
  template: QuestTemplate;
  /** Current progress, 0..target. */
  progress: number;
  /** Has the player claimed the reward yet? */
  claimed: boolean;
  /** Timestamp ms when the quest was rolled. */
  rolledAt: number;
}

/* ─── Quest templates ────────────────────────────────────────────────── */

/* DAILY pool — 12 quests. 3 selected per day (1 trivial guaranteed + 2 random). */
export const DAILY_QUESTS: readonly QuestTemplate[] = [
  // Trivial — guaranteed slot
  { id: 'd-login', kind: 'login', title: 'Giriş yap', hint: 'Bugün siteye giriş yap', target: 1, rewards: [{ kind: 'cc', amount: 50 }, { kind: 'xp', amount: 200 }], difficulty: 'kolay', trivial: true },

  // Easy wager
  { id: 'd-wager-1k', kind: 'wager', title: 'Bahis koy', hint: '1.000 CC kadar bahis koy (her oyun sayar)', target: 1000, rewards: [{ kind: 'cc', amount: 150 }, { kind: 'xp', amount: 500 }], difficulty: 'kolay' },
  { id: 'd-wager-5k', kind: 'wager', title: 'Aktif oyuncu', hint: '5.000 CC kadar bahis koy', target: 5000, rewards: [{ kind: 'cc', amount: 500 }, { kind: 'xp', amount: 1200 }], difficulty: 'orta' },

  // Variety
  { id: 'd-variety-3', kind: 'variety', title: 'Çeşitli', hint: '3 farklı oyun oyna', target: 3, rewards: [{ kind: 'cc', amount: 200 }, { kind: 'xp', amount: 600 }], difficulty: 'kolay' },

  // Game-specific play count
  { id: 'd-crash-5', kind: 'play_game', game: 'crash', title: 'Crash 5×', hint: 'Crash\'te 5 round oyna', target: 5, rewards: [{ kind: 'cc', amount: 200 }, { kind: 'xp', amount: 700 }], difficulty: 'kolay', href: '/games/crash' },
  { id: 'd-mines-5', kind: 'play_game', game: 'mines', title: 'Mines 5×', hint: 'Mines\'ta 5 round oyna', target: 5, rewards: [{ kind: 'cc', amount: 250 }, { kind: 'xp', amount: 700 }], difficulty: 'orta', href: '/games/mines' },
  { id: 'd-dice-10', kind: 'play_game', game: 'dice', title: 'Dice 10×', hint: 'Dice\'ta 10 round oyna', target: 10, rewards: [{ kind: 'cc', amount: 200 }, { kind: 'xp', amount: 600 }], difficulty: 'kolay', href: '/games/dice' },
  { id: 'd-tower-3', kind: 'play_game', game: 'tower', title: 'Tower tırman', hint: 'Tower\'da 3 round oyna', target: 3, rewards: [{ kind: 'cc', amount: 250 }, { kind: 'xp', amount: 700 }], difficulty: 'orta', href: '/games/tower' },
  { id: 'd-plinko-5', kind: 'play_game', game: 'plinko', title: 'Plinko 5×', hint: 'Plinko\'da 5 top düşür', target: 5, rewards: [{ kind: 'cc', amount: 200 }, { kind: 'xp', amount: 600 }], difficulty: 'kolay', href: '/games/plinko' },

  // Multiplier hit — high variance
  { id: 'd-crash-5x', kind: 'multiplier', game: 'crash', title: 'Crash\'te 5x', hint: 'Crash\'te 5x veya üzeri çekil', target: 1, rewards: [{ kind: 'cc', amount: 400 }, { kind: 'xp', amount: 900 }], difficulty: 'zor', href: '/games/crash' },
  { id: 'd-plinko-bigslot', kind: 'multiplier', game: 'plinko', title: 'Plinko jackpot', hint: 'Plinko\'da en yüksek slot\'a düşür', target: 1, rewards: [{ kind: 'free_spin', amount: 1 }, { kind: 'xp', amount: 1000 }], difficulty: 'zor', href: '/games/plinko' },

  // Case-related
  { id: 'd-open-3', kind: 'open_case', title: 'Case avcısı', hint: '3 case aç', target: 3, rewards: [{ kind: 'cc', amount: 200 }, { kind: 'xp', amount: 600 }], difficulty: 'kolay', href: '/games/case-opening' },
  { id: 'd-battle-1', kind: 'case_battle', title: 'Battle\'a katıl', hint: '1 case battle oyna', target: 1, rewards: [{ kind: 'cc', amount: 300 }, { kind: 'xp', amount: 700 }], difficulty: 'orta', href: '/games/case-battles' },

  // Whale bait
  { id: 'd-big-bet', kind: 'big_bet', title: 'High roller', hint: 'Tek bahiste 500+ CC bahis koy', target: 500, rewards: [{ kind: 'free_spin', amount: 1 }, { kind: 'xp', amount: 1000 }], difficulty: 'zor' },
];

/* WEEKLY — fixed 5 quests, same set each week (amounts could rotate later). */
export const WEEKLY_QUESTS: readonly QuestTemplate[] = [
  { id: 'w-wager-50k', kind: 'wager', title: 'Haftalık Bahis', hint: '50.000 CC kadar bahis koy', target: 50_000, rewards: [{ kind: 'cc', amount: 1000 }, { kind: 'xp', amount: 3000 }], difficulty: 'orta' },
  { id: 'w-open-25', kind: 'open_case', title: 'Case Maratonu', hint: '25 case aç', target: 25, rewards: [{ kind: 'case_key', amount: 1 }, { kind: 'xp', amount: 3000 }], difficulty: 'orta', href: '/games/case-opening' },
  { id: 'w-variety-6', kind: 'variety', title: 'Çok Yönlü', hint: '6 farklı oyun oyna', target: 6, rewards: [{ kind: 'cc', amount: 1500 }, { kind: 'xp', amount: 3000 }], difficulty: 'orta' },
  { id: 'w-crash-25x', kind: 'multiplier', game: 'crash', title: 'Büyük Çıkış', hint: 'Crash\'te 25x veya üzeri çekil', target: 1, rewards: [{ kind: 'cc', amount: 2000 }, { kind: 'xp', amount: 4000 }], difficulty: 'zor', href: '/games/crash' },
  { id: 'w-login-5', kind: 'login', title: 'Sadık Üye', hint: '5 gün üst üste giriş yap', target: 5, rewards: [{ kind: 'cc', amount: 1500 }, { kind: 'case_key', amount: 1 }, { kind: 'xp', amount: 3000 }], difficulty: 'orta' },
];

/* META — 1 weekly meta quest. */
export const WEEKLY_META: QuestTemplate = {
  id: 'w-meta',
  kind: 'variety', // semantics: count of completed weeklies
  title: 'Hafta Şampiyonu',
  hint: 'Bu haftaki 4 weekly quest\'i tamamla',
  target: 4,
  rewards: [{ kind: 'cc', amount: 5000 }, { kind: 'case_key', amount: 1 }, { kind: 'xp', amount: 5000 }],
  difficulty: 'zor',
};

/* ─── Date helpers ───────────────────────────────────────────────────── */

function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
}

function weekKey(ts: number): string {
  const d = new Date(ts);
  // ISO week-ish: just use year + week number based on day-of-year / 7
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  const days = Math.floor((d.getTime() - start) / 86_400_000);
  const week = Math.floor((days + new Date(start).getUTCDay()) / 7);
  return `${d.getUTCFullYear()}-W${week}`;
}

function nextDailyResetMs(): number {
  const d = new Date();
  d.setUTCHours(24, 0, 0, 0);
  return d.getTime();
}

function nextWeeklyResetMs(): number {
  // Next Monday 00:00 UTC
  const d = new Date();
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  const daysUntilMonday = day === 1 ? 7 : (8 - day) % 7;
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + daysUntilMonday);
  return d.getTime();
}

/* ─── Roll helpers ───────────────────────────────────────────────────── */

function pickRandom<T>(arr: readonly T[], n: number, exclude: Set<string> = new Set()): T[] {
  const pool = arr.filter((x): x is T & { id: string } =>
    'id' in (x as object) && !exclude.has((x as { id: string }).id),
  );
  const out: T[] = [];
  const idxs = new Set<number>();
  while (out.length < n && idxs.size < pool.length) {
    const i = Math.floor(Math.random() * pool.length);
    if (idxs.has(i)) continue;
    idxs.add(i);
    out.push(pool[i]!);
  }
  return out;
}

function rollDaily(): QuestInstance[] {
  const trivial = DAILY_QUESTS.filter((q) => q.trivial === true);
  const nonTrivial = DAILY_QUESTS.filter((q) => q.trivial !== true);
  const selected: QuestTemplate[] = [];
  selected.push(...pickRandom(trivial, 1));
  selected.push(...pickRandom(nonTrivial, 2));
  const now = Date.now();
  return selected.map((t) => ({ template: t, progress: 0, claimed: false, rolledAt: now }));
}

function rollWeekly(): QuestInstance[] {
  const now = Date.now();
  return WEEKLY_QUESTS.map((t) => ({ template: t, progress: 0, claimed: false, rolledAt: now }));
}

function rollMeta(): QuestInstance {
  return { template: WEEKLY_META, progress: 0, claimed: false, rolledAt: Date.now() };
}

/* ─── Store ──────────────────────────────────────────────────────────── */

export interface QuestsState {
  /** YYYY-M-D key for the daily set's rolled date. */
  dailyKey: string;
  /** YYYY-Wn key for the weekly set's rolled date. */
  weeklyKey: string;
  daily: QuestInstance[];
  weekly: QuestInstance[];
  meta: QuestInstance | null;
  /** Has the player claimed today's daily completion chest? */
  dailyChestClaimed: boolean;
  /** Has the player used their free reroll today? */
  rerollUsed: boolean;
  /** Last-reset day key, for chest/reroll tracking. */
  lastChestDay: string;
}

interface QuestsApi extends QuestsState {
  /** Roll a new daily/weekly set if needed (call on mount). */
  refresh: () => void;
  /** Progress a quest matching `kind` (and optional game). Increments by `amount`. */
  progressQuest: (kind: QuestKind, amount?: number, opts?: { game?: string }) => void;
  /** Claim a daily quest's reward. */
  claimDaily: (idx: number) => { rewards: QuestReward[] } | null;
  /** Claim a weekly quest's reward. */
  claimWeekly: (idx: number) => { rewards: QuestReward[] } | null;
  /** Claim the meta quest reward. */
  claimMeta: () => { rewards: QuestReward[] } | null;
  /** Roll an unclaimed daily quest to a new one. Costs the daily reroll. */
  reroll: (idx: number) => boolean;
  /** Claim the daily completion chest if 3/3 dailies are done. */
  claimDailyChest: () => { ccBonus: number } | null;
  resetAll: () => void;
}

const empty: QuestsState = {
  dailyKey: '',
  weeklyKey: '',
  daily: [],
  weekly: [],
  meta: null,
  dailyChestClaimed: false,
  rerollUsed: false,
  lastChestDay: '',
};

export const useQuests = create<QuestsApi>()(
  persist(
    (set, get) => ({
      ...empty,

      refresh: () => {
        const now = Date.now();
        const dk = dayKey(now);
        const wk = weekKey(now);
        const s = get();

        let next: Partial<QuestsState> = {};

        if (s.dailyKey !== dk) {
          next = {
            ...next,
            dailyKey: dk,
            daily: rollDaily(),
            dailyChestClaimed: false,
            rerollUsed: false,
            lastChestDay: dk,
          };
        }
        if (s.weeklyKey !== wk) {
          next = { ...next, weeklyKey: wk, weekly: rollWeekly(), meta: rollMeta() };
        }
        if (Object.keys(next).length > 0) set(next);
      },

      progressQuest: (kind, amount = 1, opts) => {
        const s = get();
        const advance = (qs: QuestInstance[]): QuestInstance[] => qs.map((q) => {
          if (q.claimed) return q;
          if (q.template.kind !== kind) return q;
          if (q.template.game !== undefined && q.template.game !== opts?.game) return q;
          const newProgress = Math.min(q.template.target, q.progress + amount);
          return { ...q, progress: newProgress };
        });
        const newDaily = advance(s.daily);
        const newWeekly = advance(s.weekly);

        // Meta auto-progresses on weekly completion
        let newMeta = s.meta;
        if (newMeta !== null && !newMeta.claimed) {
          const wcompleted = newWeekly.filter((q) => q.progress >= q.template.target).length;
          newMeta = { ...newMeta, progress: Math.min(newMeta.template.target, wcompleted) };
        }

        set({ daily: newDaily, weekly: newWeekly, meta: newMeta });
      },

      claimDaily: (idx) => {
        const s = get();
        const q = s.daily[idx];
        if (!q || q.claimed) return null;
        if (q.progress < q.template.target) return null;
        const next = [...s.daily];
        next[idx] = { ...q, claimed: true };
        set({ daily: next });
        return { rewards: q.template.rewards };
      },

      claimWeekly: (idx) => {
        const s = get();
        const q = s.weekly[idx];
        if (!q || q.claimed) return null;
        if (q.progress < q.template.target) return null;
        const next = [...s.weekly];
        next[idx] = { ...q, claimed: true };
        // Also bump meta progress (in case it wasn't already)
        let newMeta = s.meta;
        if (newMeta !== null && !newMeta.claimed) {
          const wcompleted = next.filter((it) => it.progress >= it.template.target).length;
          newMeta = { ...newMeta, progress: Math.min(newMeta.template.target, wcompleted) };
        }
        set({ weekly: next, meta: newMeta });
        return { rewards: q.template.rewards };
      },

      claimMeta: () => {
        const s = get();
        if (s.meta === null || s.meta.claimed) return null;
        if (s.meta.progress < s.meta.template.target) return null;
        set({ meta: { ...s.meta, claimed: true } });
        return { rewards: s.meta.template.rewards };
      },

      reroll: (idx) => {
        const s = get();
        if (s.rerollUsed) return false;
        const q = s.daily[idx];
        if (!q || q.claimed) return false;
        // Pick a new template not in current set
        const currentIds = new Set(s.daily.map((it) => it.template.id));
        const pool = q.template.trivial === true
          ? DAILY_QUESTS.filter((t) => t.trivial === true)
          : DAILY_QUESTS.filter((t) => t.trivial !== true);
        const candidates = pool.filter((t) => !currentIds.has(t.id));
        if (candidates.length === 0) return false;
        const picked = candidates[Math.floor(Math.random() * candidates.length)]!;
        const next = [...s.daily];
        next[idx] = { template: picked, progress: 0, claimed: false, rolledAt: Date.now() };
        set({ daily: next, rerollUsed: true });
        return true;
      },

      claimDailyChest: () => {
        const s = get();
        if (s.dailyChestClaimed) return null;
        const completed = s.daily.filter((q) => q.claimed).length;
        if (completed < 3) return null;
        // 50–500 CC random chest
        const ccBonus = 50 + Math.floor(Math.random() * 451);
        set({ dailyChestClaimed: true });
        return { ccBonus };
      },

      resetAll: () => set(empty),
    }),
    {
      name: 'crazycase.quests.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);

/* ─── Helpers ────────────────────────────────────────────────────────── */

export function rewardLabel(r: QuestReward): string {
  if (r.kind === 'cc')        return `${r.amount.toLocaleString('tr-TR')} CC`;
  if (r.kind === 'free_spin') return `${r.amount}× Free Spin`;
  if (r.kind === 'case_key')  return `${r.amount}× Anahtar`;
  if (r.kind === 'xp')        return `+${r.amount.toLocaleString('tr-TR')} XP`;
  return '—';
}

export function rewardIconSlug(r: QuestReward): string {
  if (r.kind === 'cc')        return 'bp-reward-cc';
  if (r.kind === 'free_spin') return 'bp-reward-spin';
  if (r.kind === 'case_key')  return 'bp-reward-key';
  if (r.kind === 'xp')        return 'quest-icon-xp';
  return 'bp-reward-cc';
}

export function dailyResetMs(): number {
  return Math.max(0, nextDailyResetMs() - Date.now());
}

export function weeklyResetMs(): number {
  return Math.max(0, nextWeeklyResetMs() - Date.now());
}
