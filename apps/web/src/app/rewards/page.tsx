import type { Metadata } from 'next';
import { RewardsView } from './rewards-view';

export const metadata: Metadata = {
  title: 'Ödüller · CrazyCase',
  description: 'Günlük ödüller, rakeback, promo kodlar ve reload bonusları.',
};

export default function RewardsPage() {
  return <RewardsView />;
}
