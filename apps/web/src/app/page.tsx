import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { GAMES } from '@/lib/games';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';

export default function HomePage() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-20">
      <header className="mb-12 max-w-2xl">
        <Badge size="sm" tone="accent" className="mb-4">
          <span className="h-1.5 w-1.5 rounded-full bg-[color:var(--color-accent)]" />
          Free Play · V1
        </Badge>
        <Heading level="display" as="h1">
          <span className="text-[color:var(--color-label-primary)]">Crazy</span>
          <span className="text-[color:var(--color-accent)]">Case</span>
        </Heading>
        <Text variant="body" className="mt-4 text-[17px]">
          CS2 skin trading platform. Provably Fair, açık-kaynak verifier, 19 oyun modu.
        </Text>
      </header>

      <section>
        <div className="mb-5 flex items-end justify-between">
          <Heading level="title-2" as="h2">
            Oyunlar
          </Heading>
          <Text variant="footnote" as="span">
            {GAMES.length} mod
          </Text>
        </div>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {GAMES.map((game) => (
            <li key={game.slug}>
              <Link href={`/games/${game.slug}`} className="block">
                <Card variant="solid" padding="md" radius="md" interactive className="group h-full">
                  <div className="flex items-center justify-between">
                    <Heading level="headline" as="h3" className="truncate">
                      {game.name}
                    </Heading>
                    <ArrowRight
                      className="h-4 w-4 text-[color:var(--color-label-tertiary)] transition group-hover:translate-x-0.5 group-hover:text-[color:var(--color-accent)]"
                      aria-hidden
                    />
                  </div>
                  <Text variant="footnote" className="mt-1 truncate">
                    {game.tagline}
                  </Text>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
