'use client';

import { useEffect, useState } from 'react';
import { useProfile } from '@/lib/profile';
import { useWallet } from '@/lib/store';
import { useProfileSummary } from '@/lib/profile-derived';
import {
  AchievementGrid,
  ActivityFeed,
  GameStatsGrid,
  InventorySummary,
  ProfileHero,
} from '@/components/profile';
import { Skeleton } from '@/components/ui/skeleton';

export function ProfileView() {
  const [mounted, setMounted] = useState(false);
  const initialiseProfile = useProfile((s) => s.initialise);
  const initialiseWallet = useWallet((s) => s.initialiseIfNeeded);
  const summary = useProfileSummary();

  useEffect(() => {
    initialiseProfile();
    initialiseWallet();
    setMounted(true);
  }, [initialiseProfile, initialiseWallet]);

  if (!mounted) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <ProfileHero
        totalWageredCC={summary.totalWageredCC}
        netCC={summary.netCC}
        biggestWinCC={summary.biggestWinCC}
        level={summary.level}
        xpIntoLevel={summary.xpIntoLevel}
        xpForNextLevel={summary.xpForNextLevel}
      />

      <InventorySummary
        inventoryCount={summary.inventoryCount}
        inventoryValueCC={summary.inventoryValueCC}
      />

      <GameStatsGrid byGame={summary.byGame} />
      <AchievementGrid achievements={summary.achievements} />
      <ActivityFeed entries={summary.recentActivity} />
    </div>
  );
}
