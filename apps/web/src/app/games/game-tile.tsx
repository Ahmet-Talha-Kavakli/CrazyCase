import Link from 'next/link';
import Image from 'next/image';
import { ArrowUpRight, Lock } from 'lucide-react';
import type { GameMeta } from '@/lib/games';

const COL = {
  border:    'rgba(255,255,255,0.06)',
  borderHi:  'rgba(255,255,255,0.14)',
  textHi:    'rgba(255,255,255,0.96)',
  text:      'rgba(255,255,255,0.78)',
  textLo:    'rgba(255,255,255,0.5)',
  textXLo:   'rgba(255,255,255,0.36)',
  accent:    '#10b981',
} as const;

const CATEGORY_LABEL: Record<GameMeta['category'], string> = {
  core: 'Core',
  crash: 'Crash',
  classic: 'Klasik',
  battle: 'Battle',
  multiplayer: 'Multiplayer',
};

interface Props {
  game: GameMeta;
}

export function GameTile({ game }: Props) {
  const playable = game.status === 'playable';

  const inner = (
    <article
      className="group relative flex h-full flex-col overflow-hidden rounded-2xl border transition-all"
      style={{
        background: '#13161c',
        borderColor: COL.border,
      }}
    >
      {/* Hero image — real Fal.ai tile render at /games/{slug}/tile.jpg */}
      <div className="relative aspect-4/3 w-full overflow-hidden">
        <Image
          src={`/games/${game.slug}/tile.jpg`}
          alt={game.name}
          fill
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 33vw, 25vw"
          className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          style={{ opacity: playable ? 1 : 0.55, filter: playable ? 'none' : 'grayscale(0.6)' }}
        />
        <div className="absolute inset-0" style={{
          background: 'linear-gradient(180deg, rgba(15,18,23,0.15) 50%, rgba(15,18,23,0.95) 100%)',
        }} />

        {/* Top-left category chip */}
        <div className="absolute left-3 top-3 z-10">
          <span className="rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest" style={{
            background: 'rgba(0,0,0,0.55)',
            borderColor: COL.borderHi,
            color: COL.text,
            backdropFilter: 'blur(6px)',
          }}>
            {CATEGORY_LABEL[game.category]}
          </span>
        </div>

        {/* Top-right status */}
        <div className="absolute right-3 top-3 z-10">
          {playable ? (
            <span className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest" style={{
              background: 'rgba(0,0,0,0.55)',
              color: COL.accent,
              backdropFilter: 'blur(6px)',
            }}>
              <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: COL.accent }} />
              Canlı
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest" style={{
              background: 'rgba(0,0,0,0.55)',
              borderColor: COL.border,
              color: COL.textLo,
              backdropFilter: 'blur(6px)',
            }}>
              <Lock className="h-2.5 w-2.5" />
              Yakında
            </span>
          )}
        </div>

        {/* Bottom: name + tagline */}
        <div className="absolute inset-x-0 bottom-0 flex flex-col gap-0.5 p-4">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="truncate text-[18px] font-semibold leading-none tracking-tight" style={{ color: COL.textHi }}>
              {game.name}
            </h3>
            {game.altName !== undefined && (
              <span className="shrink-0 text-[10px]" style={{ color: COL.textXLo }}>
                {game.altName}
              </span>
            )}
          </div>
          <p className="truncate text-[12px]" style={{ color: COL.text }}>
            {game.tagline}
          </p>
        </div>
      </div>

      {/* Footer CTA */}
      <div className="flex items-center justify-between border-t px-4 py-3" style={{ borderColor: COL.border }}>
        {playable ? (
          <>
            <span className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: COL.textLo }}>
              Oyna
            </span>
            <ArrowUpRight
              className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
              style={{ color: COL.accent }}
            />
          </>
        ) : (
          <span className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
            Geliştiriliyor
          </span>
        )}
      </div>
    </article>
  );

  if (!playable) {
    return <div className="cursor-not-allowed">{inner}</div>;
  }

  return (
    <Link href={`/games/${game.slug}`} className="block">
      {inner}
    </Link>
  );
}
