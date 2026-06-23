import type { Metadata } from 'next';
import { GamesHub } from './games-hub';

export const metadata: Metadata = {
  title: 'Oyunlar',
  description: '19 oyun modu — crash, roulette, plinko, wheel, coinflip ve daha fazlası.',
};

export default function GamesPage() {
  return <GamesHub />;
}
