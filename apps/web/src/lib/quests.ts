'use client';

export type QuestId =
  | 'play-3-rounds'
  | 'play-10-rounds'
  | 'win-3-crash'
  | 'win-2x-multiplier'
  | 'win-5x-multiplier'
  | 'wager-10k'
  | 'open-case'
  | 'mines-cashout'
  | 'roulette-win'
  | 'big-win-1000';

export type QuestCadence = 'daily' | 'weekly';

export type QuestRewardKind = 'cc' | 'xp' | 'multiplier';

export interface QuestReward {
  kind: QuestRewardKind;
  amount: number;
  label: string;
}

export interface QuestDefinition {
  id: QuestId;
  title: string;
  description: string;
  cadence: QuestCadence;
  target: number;
  reward: QuestReward;
}

/**
 * Quest catalogue. V1 uses a static rotation — for daily quests we pick 3
 * deterministically based on the calendar date; for weekly we pick 2 based on
 * the ISO week. The store is stateless (no claim tracking yet) — UI just shows
 * progress derived from the player's existing stats.
 */
export const QUEST_CATALOGUE: readonly QuestDefinition[] = [
  {
    id: 'play-3-rounds',
    title: '3 round oyna',
    description: 'Herhangi 3 oyunda round çıkar.',
    cadence: 'daily',
    target: 3,
    reward: { kind: 'cc', amount: 500, label: '+500 CC' },
  },
  {
    id: 'play-10-rounds',
    title: '10 round oyna',
    description: 'Bugün 10 round çıkar.',
    cadence: 'daily',
    target: 10,
    reward: { kind: 'cc', amount: 2_000, label: '+2.000 CC' },
  },
  {
    id: 'win-3-crash',
    title: '3 Crash kazan',
    description: 'Crash veya Crash+ veya Lava oyununda 3 kez patlamadan çekil.',
    cadence: 'daily',
    target: 3,
    reward: { kind: 'cc', amount: 1_500, label: '+1.500 CC' },
  },
  {
    id: 'win-2x-multiplier',
    title: '2× çek',
    description: 'Crash sınıfı bir oyunda 2× ve üstü çekil.',
    cadence: 'daily',
    target: 1,
    reward: { kind: 'xp', amount: 1_000, label: '+1.000 XP' },
  },
  {
    id: 'win-5x-multiplier',
    title: '5× çek',
    description: 'Crash sınıfı bir oyunda 5× ve üstü çekil.',
    cadence: 'weekly',
    target: 1,
    reward: { kind: 'cc', amount: 10_000, label: '+10.000 CC' },
  },
  {
    id: 'wager-10k',
    title: '10.000 CC bahis',
    description: 'Bugün toplam 10.000 CC bahis yerleştir.',
    cadence: 'daily',
    target: 10_000,
    reward: { kind: 'cc', amount: 1_000, label: '+1.000 CC' },
  },
  {
    id: 'open-case',
    title: '5 kasa aç',
    description: 'Case Opening oyununda 5 kasa aç.',
    cadence: 'daily',
    target: 5,
    reward: { kind: 'cc', amount: 1_000, label: '+1.000 CC' },
  },
  {
    id: 'mines-cashout',
    title: 'Mines\'ta 5 cashout',
    description: 'Mines oyununda patlamadan 5 kez çekil.',
    cadence: 'daily',
    target: 5,
    reward: { kind: 'cc', amount: 1_500, label: '+1.500 CC' },
  },
  {
    id: 'roulette-win',
    title: 'Roulette\'te 3 kez kazan',
    description: 'Roulette\'te art arda olmasına gerek yok — toplam 3 round kazan.',
    cadence: 'weekly',
    target: 3,
    reward: { kind: 'cc', amount: 5_000, label: '+5.000 CC' },
  },
  {
    id: 'big-win-1000',
    title: 'Tek roundda 1.000 CC kazan',
    description: 'Herhangi bir oyunda tek roundda net 1.000 CC veya daha fazla kazan.',
    cadence: 'weekly',
    target: 1_000,
    reward: { kind: 'cc', amount: 5_000, label: '+5.000 CC' },
  },
];

function dayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 0);
  const diff = date.getTime() - start.getTime();
  return Math.floor(diff / (1000 * 60 * 60 * 24));
}

function isoWeek(date: Date): number {
  const target = new Date(date.valueOf());
  const dayNr = (date.getDay() + 6) % 7;
  target.setDate(target.getDate() - dayNr + 3);
  const firstThursday = new Date(target.getFullYear(), 0, 4);
  return 1 + Math.round(((target.getTime() - firstThursday.getTime()) / 86400000 - 3 + ((firstThursday.getDay() + 6) % 7)) / 7);
}

export function activeDailyQuests(now: Date = new Date()): QuestDefinition[] {
  const daily = QUEST_CATALOGUE.filter((q) => q.cadence === 'daily');
  const seed = dayOfYear(now);
  return rotate(daily, seed, 3);
}

export function activeWeeklyQuests(now: Date = new Date()): QuestDefinition[] {
  const weekly = QUEST_CATALOGUE.filter((q) => q.cadence === 'weekly');
  const seed = isoWeek(now);
  return rotate(weekly, seed, 2);
}

function rotate<T>(list: T[], offset: number, take: number): T[] {
  if (list.length === 0) return [];
  const norm = ((offset % list.length) + list.length) % list.length;
  const rotated = [...list.slice(norm), ...list.slice(0, norm)];
  return rotated.slice(0, take);
}
