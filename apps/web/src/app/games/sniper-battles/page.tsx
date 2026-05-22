import type { Metadata } from 'next';
import { GAMES } from '@/lib/games';

const game = GAMES.find((g) => g.slug === 'sniper-battles')!;

export const metadata: Metadata = {
  title: game.name,
  description: game.tagline,
};

export default function Page() {
  return (
    <section>
      <h1 className="text-3xl font-bold text-[color:var(--color-label-primary)]">{game.name}</h1>
      <p className="mt-2 text-[color:var(--color-label-secondary)]">{game.tagline}</p>
      <div className="mt-12 rounded-[--radius-lg] border border-dashed border-[color:var(--color-separator)] p-12 text-center text-[color:var(--color-label-secondary)]">
        Oyun motoru bağlanacak.
      </div>
    </section>
  );
}
