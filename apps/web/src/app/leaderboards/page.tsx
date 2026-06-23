import type { Metadata } from 'next';
import { LeaderboardView } from './leaderboard-view';

export const metadata: Metadata = {
  title: 'Liderlik · CrazyCase',
  description: 'Günlük, haftalık, aylık yarışlar. $5K\'dan $100K\'a kadar ödül havuzu.',
};

export default function LeaderboardsPage() {
  return <LeaderboardView />;
}
