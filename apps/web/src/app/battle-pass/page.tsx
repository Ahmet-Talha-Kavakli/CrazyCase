import type { Metadata } from 'next';
import { BattlePassView } from './battle-pass-view';

export const metadata: Metadata = {
  title: 'Battle Pass · CrazyCase',
  description: 'Phantom Strike Sezonu — 100 tier, 6 gerçek CS2 skini, 84 günlük av sezonu.',
};

export default function BattlePassPage() {
  return <BattlePassView />;
}
