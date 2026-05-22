import Link from 'next/link';
import { BalanceBar } from '@/components/balance-bar';
import { GAMES } from '@/lib/games';

export default function GamesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-7xl px-6 py-0">
      <BalanceBar />
      <nav className="mb-6 flex flex-wrap gap-1">
        <Link
          href="/"
          className="rounded-[--radius-sm] px-3 py-1.5 text-sm text-[color:var(--color-label-secondary)] hover:bg-[color:var(--color-surface-secondary)]"
        >
          ← Ana sayfa
        </Link>
        {GAMES.map((game) => (
          <Link
            key={game.slug}
            href={`/games/${game.slug}`}
            className="rounded-[--radius-sm] px-3 py-1.5 text-sm text-[color:var(--color-label-secondary)] transition hover:bg-[color:var(--color-surface-secondary)]"
          >
            {game.name}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
