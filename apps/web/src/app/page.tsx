import Link from 'next/link';
import { GAMES } from '@/lib/games';

export default function HomePage() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-16">
      <header className="mb-12">
        <h1 className="text-4xl font-bold tracking-tight text-[color:var(--color-label-primary)]">
          CrazyCase
        </h1>
        <p className="mt-2 text-[color:var(--color-label-secondary)]">
          CS2 skin trading platform.
        </p>
      </header>

      <section>
        <h2 className="mb-4 text-xl font-semibold text-[color:var(--color-label-primary)]">
          Games
        </h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {GAMES.map((game) => (
            <li key={game.slug}>
              <Link
                href={`/games/${game.slug}`}
                className="block rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] px-4 py-3 transition hover:border-[color:var(--color-accent)]"
              >
                <div className="font-medium text-[color:var(--color-label-primary)]">
                  {game.name}
                </div>
                <div className="mt-0.5 text-sm text-[color:var(--color-label-secondary)]">
                  {game.tagline}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
