import type { Metadata } from 'next';
import Link from 'next/link';
import { SEED_CASES } from '@crazycase/game-case-opening';
import { ccToUsd, formatCC, rarityColor } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Case Opening',
  description: 'Kasa aç, skinleri envanterine ekle. Provably Fair.',
};

export default function CaseOpeningHome() {
  return (
    <section>
      <header className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-[color:var(--color-label-primary)]">
          Case Opening
        </h1>
        <p className="mt-2 max-w-2xl text-[color:var(--color-label-secondary)]">
          Bir kasa seç, aç, skinin sana düşsün. Her round HMAC-SHA256 ile imzalanır —
          server seed önceden hash'i yayınlanır, sonra açılır. Sonucu kendin doğrulayabilirsin.
        </p>
      </header>

      <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {SEED_CASES.map((c) => {
          const topSkin = c.pool.reduce((best, item) =>
            item.skin.priceCC > best.skin.priceCC ? item : best,
          );
          return (
            <li key={c.id}>
              <Link
                href={`/games/case-opening/${c.slug}`}
                className="group relative block overflow-hidden rounded-[--radius-lg] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] p-5 transition hover:-translate-y-0.5 hover:border-[color:var(--color-accent)] hover:shadow-lg"
              >
                <div
                  className="mb-4 aspect-[4/3] rounded-[--radius-md]"
                  style={{
                    background: `radial-gradient(circle at 50% 40%, ${rarityColor(topSkin.skin.rarity)}30, transparent 60%), linear-gradient(135deg, ${rarityColor(topSkin.skin.rarity)}15, var(--color-surface-tertiary))`,
                  }}
                />
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-[color:var(--color-label-primary)]">
                      {c.name}
                    </h2>
                    <p className="mt-0.5 text-sm text-[color:var(--color-label-secondary)]">
                      Top drop: {topSkin.skin.name}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-semibold tabular-nums text-[color:var(--color-label-primary)]">
                      {formatCC(c.priceCC)} CC
                    </div>
                    <div className="text-xs text-[color:var(--color-label-tertiary)]">
                      ≈ {ccToUsd(c.priceCC)}
                    </div>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between text-xs text-[color:var(--color-label-tertiary)]">
                  <span>{c.pool.length} skin</span>
                  <span className="font-medium text-[color:var(--color-accent)] opacity-0 transition group-hover:opacity-100">
                    Aç →
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
