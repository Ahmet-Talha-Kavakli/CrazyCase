import type { Metadata } from 'next';
import { BonusesView } from './bonuses-view';

export const metadata: Metadata = {
  title: 'Yatırım Bonusları · CrazyCase',
  description: 'İlk yatırım, haftalık reload ve high roller match bonusları.',
};

export default function BonusesPage() {
  return <BonusesView />;
}
