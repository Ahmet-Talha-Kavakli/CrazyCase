import Link from 'next/link';
import { ChevronLeft, Clock, Sparkles } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Heading, Text } from '@/components/ui/typography';
import { PageHeader } from '@/components/layout/page-header';
import { GAMES, PLAYABLE_GAMES, type GameMeta } from '@/lib/games';

interface Props {
  game: GameMeta;
}

export function ComingSoonGame({ game }: Props) {
  const sameCategory = GAMES.filter((g) => g.category === game.category && g.slug !== game.slug);
  return (
    <section className="space-y-12">
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-sm text-[color:var(--color-label-secondary)] hover:text-[color:var(--color-label-primary)]"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden />
        Tüm oyunlar
      </Link>

      <PageHeader
        eyebrow={
          <Badge size="sm" tone="neutral">
            <Clock className="h-3 w-3" aria-hidden />
            Yakında
          </Badge>
        }
        title={game.name}
        description={game.tagline}
        actions={
          <Link href="/games/case-opening">
            <Button variant="primary" leftIcon={<Sparkles className="h-4 w-4" aria-hidden />}>
              Oynanabilir oyuna git
            </Button>
          </Link>
        }
      />

      <Card variant="glass" radius="xl" padding="xl">
        <div className="mx-auto max-w-2xl space-y-4 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[color:var(--color-accent)]/15">
            <Clock className="h-6 w-6 text-[color:var(--color-accent)]" aria-hidden />
          </div>
          <Heading level="title-2" as="h2">
            Bu oyun henüz geliştiriliyor
          </Heading>
          <Text className="text-[color:var(--color-label-secondary)]">
            {game.name}, V1 launch'tan önce GameEngine abstraction'ı üzerinde inşa ediliyor.
            Tüm 19 oyun aynı çekirdek motoru, Provably Fair primitive'lerini ve wallet API'sini paylaşır —
            bu yüzden her oyun "{PLAYABLE_GAMES[0]?.name ?? 'Case Opening'}" ile aynı seviyede güven ve audit sağlar.
          </Text>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            {PLAYABLE_GAMES.map((g) => (
              <Link key={g.slug} href={`/games/${g.slug}`}>
                <Button variant="secondary" size="sm">
                  {g.name} oyna
                </Button>
              </Link>
            ))}
          </div>
        </div>
      </Card>

      {sameCategory.length > 0 && (
        <section className="space-y-4">
          <Heading level="title-3" as="h2">
            Benzer oyunlar
          </Heading>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {sameCategory.map((g) => (
              <li key={g.slug}>
                <Card variant="solid" padding="md" radius="md" className="flex h-full flex-col justify-between">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Heading level="headline" as="h3" className="truncate">
                        {g.name}
                      </Heading>
                      <Text variant="footnote" className="mt-1 truncate">
                        {g.tagline}
                      </Text>
                    </div>
                    {g.status === 'playable' ? (
                      <Badge size="xs" tone="accent">
                        Oynanabilir
                      </Badge>
                    ) : (
                      <Badge size="xs" tone="neutral">
                        Yakında
                      </Badge>
                    )}
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
