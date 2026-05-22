'use client';

import { useMemo } from 'react';
import { useWallet, type HistoryEntry, type InventoryItem } from './store';
import { useCrashStats, type CrashRoundStat } from './crash-stats';

export interface ProfileSummary {
  totalRounds: number;
  totalWageredCC: bigint;
  totalPayoutCC: bigint;
  netCC: bigint;
  biggestWinCC: bigint;
  biggestMultiplier: number;
  winRate: number;
  inventoryCount: number;
  inventoryValueCC: bigint;
  byGame: {
    'case-opening': GameStats;
    crash: GameStats;
  };
  recentActivity: ActivityEntry[];
  achievements: Achievement[];
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
}

export interface GameStats {
  rounds: number;
  wageredCC: bigint;
  payoutCC: bigint;
  netCC: bigint;
  biggestWinCC: bigint;
  biggestMultiplier: number;
}

export interface ActivityEntry {
  id: string;
  gameType: string;
  label: string;
  resultLabel: string;
  multiplier: number | null;
  netCC: bigint;
  endedAt: number;
  rarity?: string;
}

export interface Achievement {
  id: string;
  name: string;
  description: string;
  earned: boolean;
  progress?: number;
  target?: number;
  rarity: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
}

function levelFromWagered(wagered: bigint): { level: number; xpIntoLevel: number; xpForNextLevel: number } {
  // Each level requires 1.4× more wagered than the previous. Level 1 starts at 0 CC.
  // 100 CC = level 2; 240 CC = level 3; 436 CC = level 4; ...
  const w = Number(wagered);
  if (w <= 0) return { level: 1, xpIntoLevel: 0, xpForNextLevel: 100 };

  let level = 1;
  let cumulative = 0;
  let need = 100;
  while (cumulative + need <= w) {
    cumulative += need;
    need = Math.round(need * 1.4);
    level += 1;
    if (level > 200) break;
  }
  return { level, xpIntoLevel: w - cumulative, xpForNextLevel: need };
}

export function useProfileSummary(): ProfileSummary {
  const inventory = useWallet((s) => s.inventory);
  const history = useWallet((s) => s.history);
  const crashStats = useCrashStats();

  return useMemo(() => buildSummary(history, inventory, crashStats.rounds), [history, inventory, crashStats.rounds]);
}

function buildSummary(
  history: HistoryEntry[],
  inventory: InventoryItem[],
  crashRounds: CrashRoundStat[],
): ProfileSummary {
  const byGame = {
    'case-opening': emptyGameStats(),
    crash: emptyGameStats(),
  } satisfies ProfileSummary['byGame'];

  let totalWagered = 0n;
  let totalPayout = 0n;
  let biggestWin = 0n;
  let biggestMultiplier = 0;
  let wins = 0;

  const activities: ActivityEntry[] = [];

  for (const entry of history) {
    const bet = BigInt(entry.costCC);
    const payout = BigInt(entry.wonSkinPriceCC);
    totalWagered += bet;
    totalPayout += payout;
    const net = payout - bet;
    if (net > biggestWin) biggestWin = net;
    if (net > 0n) wins += 1;

    const game = entry.gameType === 'crash' ? 'crash' : 'case-opening';
    byGame[game].rounds += 1;
    byGame[game].wageredCC += bet;
    byGame[game].payoutCC += payout;
    byGame[game].netCC += net;
    if (net > byGame[game].biggestWinCC) byGame[game].biggestWinCC = net;

    activities.push({
      id: `${entry.gameType}-${entry.roundId}`,
      gameType: entry.gameType,
      label: entry.caseName ?? entry.gameType,
      resultLabel: entry.wonSkinName,
      multiplier: bet > 0n ? Number(payout) / Number(bet) : null,
      netCC: net,
      endedAt: entry.endedAt,
      rarity: entry.wonSkinRarity,
    });
  }

  for (const round of crashRounds) {
    if (!round.busted && round.multiplier > biggestMultiplier) biggestMultiplier = round.multiplier;
    if (!round.busted && round.multiplier > byGame.crash.biggestMultiplier) {
      byGame.crash.biggestMultiplier = round.multiplier;
    }
  }

  const inventoryValue = inventory.reduce((sum, item) => sum + item.skin.priceCC, 0n);

  const totalRounds = history.length;
  const winRate = totalRounds > 0 ? (wins / totalRounds) * 100 : 0;
  const net = totalPayout - totalWagered;
  const { level, xpIntoLevel, xpForNextLevel } = levelFromWagered(totalWagered);

  const achievements: Achievement[] = computeAchievements({
    totalRounds,
    totalWagered,
    biggestWin,
    biggestMultiplier,
    inventoryCount: inventory.length,
    inventory,
    wins,
  });

  return {
    totalRounds,
    totalWageredCC: totalWagered,
    totalPayoutCC: totalPayout,
    netCC: net,
    biggestWinCC: biggestWin,
    biggestMultiplier,
    winRate,
    inventoryCount: inventory.length,
    inventoryValueCC: inventoryValue,
    byGame,
    recentActivity: activities.slice(0, 20),
    achievements,
    level,
    xpIntoLevel,
    xpForNextLevel,
  };
}

function emptyGameStats(): GameStats {
  return {
    rounds: 0,
    wageredCC: 0n,
    payoutCC: 0n,
    netCC: 0n,
    biggestWinCC: 0n,
    biggestMultiplier: 0,
  };
}

interface AchievementInput {
  totalRounds: number;
  totalWagered: bigint;
  biggestWin: bigint;
  biggestMultiplier: number;
  inventoryCount: number;
  inventory: InventoryItem[];
  wins: number;
}

function computeAchievements(input: AchievementInput): Achievement[] {
  const hasKnife = input.inventory.some((i) => i.skin.rarity === 'contraband');
  const hasCovert = input.inventory.some((i) => i.skin.rarity === 'covert');

  return [
    {
      id: 'first-blood',
      name: 'İlk kazanç',
      description: 'En az bir round kazan.',
      earned: input.wins >= 1,
      progress: Math.min(input.wins, 1),
      target: 1,
      rarity: 'common',
    },
    {
      id: 'ten-x-club',
      name: '10× Kulübü',
      description: 'Crash veya benzeri bir oyunda 10×+ çekil.',
      earned: input.biggestMultiplier >= 10,
      progress: Math.min(input.biggestMultiplier, 10),
      target: 10,
      rarity: 'uncommon',
    },
    {
      id: 'big-pocket',
      name: 'Büyük Cep',
      description: 'Tek roundda 5.000+ CC kazan.',
      earned: input.biggestWin >= 5_000n,
      progress: Math.min(Number(input.biggestWin), 5000),
      target: 5000,
      rarity: 'uncommon',
    },
    {
      id: 'hundred-k-wager',
      name: '100K Kulübü',
      description: 'Toplamda 100.000 CC bahsi yerleştir.',
      earned: input.totalWagered >= 100_000n,
      progress: Math.min(Number(input.totalWagered), 100_000),
      target: 100_000,
      rarity: 'rare',
    },
    {
      id: 'veteran',
      name: 'Veteran',
      description: '100 round oyna.',
      earned: input.totalRounds >= 100,
      progress: input.totalRounds,
      target: 100,
      rarity: 'rare',
    },
    {
      id: 'covert-collector',
      name: 'Covert Toplayıcı',
      description: 'Bir covert (kırmızı) skin kazan.',
      earned: hasCovert,
      rarity: 'epic',
    },
    {
      id: 'knife-club',
      name: 'Bıçak Kulübü',
      description: 'Bir bıçak (★) skin kazan.',
      earned: hasKnife,
      rarity: 'legendary',
    },
  ];
}
