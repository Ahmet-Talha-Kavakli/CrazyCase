import Link from 'next/link';
import { ArrowRight, Clock, Sparkles } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
import type { GameMeta } from '@/lib/games';

interface Props {
  game: GameMeta;
}

export function GameCard({ game }: Props) {
  const playable = game.status === 'playable';
  const content = (
    <Card
      variant="solid"
      padding="md"
      radius="md"
      interactive={playable}
      className="group flex h-full flex-col justify-between"
      aria-disabled={!playable}
    >
      <div className="flex items-start justify-between gap-2">
        <Heading level="headline" as="h3" className="truncate">
          {game.name}
        </Heading>
        {playable ? (
          <Sparkles
            className="h-4 w-4 shrink-0 text-[color:var(--color-accent)] opacity-80 transition group-hover:opacity-100"
            aria-hidden
          />
        ) : (
          <Clock className="h-4 w-4 shrink-0 text-[color:var(--color-label-tertiary)]" aria-hidden />
        )}
      </div>
      <Text variant="footnote" className="mt-1 truncate">
        {game.tagline}
      </Text>
      <div className="mt-3 flex items-center justify-between">
        {playable ? (
          <Badge size="xs" tone="accent" className="gap-1">
            <span className="h-1 w-1 rounded-full bg-[color:var(--color-accent)]" />
            Oynanabilir
          </Badge>
        ) : (
          <Badge size="xs" tone="neutral">
            Yakında
          </Badge>
        )}
        {playable && (
          <ArrowRight
            className="h-4 w-4 text-[color:var(--color-label-tertiary)] transition group-hover:translate-x-0.5 group-hover:text-[color:var(--color-accent)]"
            aria-hidden
          />
        )}
      </div>
    </Card>
  );

  if (!playable) {
    return <div className="pointer-events-none h-full opacity-60">{content}</div>;
  }

  return (
    <Link href={`/games/${game.slug}`} className="block h-full">
      {content}
    </Link>
  );
}
