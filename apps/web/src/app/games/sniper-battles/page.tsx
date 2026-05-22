import type { Metadata } from 'next';
import { ComingSoonGame } from '@/components/game';
import { GAMES } from '@/lib/games';

const game = GAMES.find((g) => g.slug === 'sniper-battles')!;

export const metadata: Metadata = {
  title: game.name,
  description: `${game.tagline} — yakında`,
};

export default function Page() {
  return <ComingSoonGame game={game} />;
}
