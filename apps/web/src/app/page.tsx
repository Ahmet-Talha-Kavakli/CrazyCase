import Link from 'next/link';
import { ArrowRight, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { SEED_CASES } from '@crazycase/game-case-opening';
import { Container } from '@/components/layout/container';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CaseCard } from '@/components/case';
import { GameCard } from '@/components/game';
import { GAMES, PLAYABLE_GAMES } from '@/lib/games';
import { RecentBigWins } from './recent-big-wins';
import { LeaderboardPreview } from './leaderboard-preview';

export default function HomePage() {
  return (
    <Container width="wide" className="space-y-20 pb-20 pt-12">
      <HeroSection />
      <RecentBigWins />
      <FeaturedCases />
      <div className="grid gap-8 lg:grid-cols-[1fr_400px]">
        <GamesSection />
        <LeaderboardPreview />
      </div>
      <FeatureRow />
    </Container>
  );
}

function HeroSection() {
  return (
    <section className="grid items-center gap-12 md:grid-cols-2">
      <div className="space-y-6">
        <Badge size="sm" tone="accent" className="gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[color:var(--color-accent)]" />
          Free Play · V1 Beta
        </Badge>
        <Heading level="display" as="h1">
          <span className="text-[color:var(--color-label-primary)]">Crazy</span>
          <span className="text-[color:var(--color-accent)]">Case</span>
        </Heading>
        <Text variant="body" className="max-w-xl text-[17px] leading-relaxed">
          CS2 skin trading platform. {GAMES.length} oyun modu, açık-kaynak verifier,
          HMAC-SHA256 ile imzalı her round. Yatırım yok — V1'de herkes 1.000.000 CC ile başlar.
        </Text>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/games/case-opening">
            <Button size="xl" rightIcon={<ArrowRight className="h-4 w-4" aria-hidden />}>
              Kasayı aç
            </Button>
          </Link>
          <Link href="/provably-fair">
            <Button size="xl" variant="secondary" leftIcon={<ShieldCheck className="h-4 w-4" aria-hidden />}>
              Provably Fair
            </Button>
          </Link>
        </div>
      </div>
      <HeroVisual />
    </section>
  );
}

function HeroVisual() {
  const featured = SEED_CASES[0]!;
  const topItem = featured.pool.reduce((best, item) =>
    item.skin.priceCC > best.skin.priceCC ? item : best,
  );
  const totalWeight = featured.pool.reduce((s, p) => s + p.weight, 0);
  const pct = (topItem.weight / totalWeight) * 100;
  return (
    <Card
      variant="glass"
      radius="xl"
      padding="lg"
      className="relative aspect-[5/4] w-full overflow-hidden"
    >
      <div
        aria-hidden
        className="absolute inset-0 opacity-70"
        style={{
          background:
            'radial-gradient(circle at 30% 30%, var(--color-accent) 0%, transparent 60%), radial-gradient(circle at 70% 70%, var(--color-system-purple) 0%, transparent 60%)',
        }}
      />
      <div className="relative flex h-full flex-col justify-between">
        <div className="flex items-center justify-between">
          <Badge size="sm" color="#0a84ff">
            <Sparkles className="h-3 w-3" aria-hidden />
            Live
          </Badge>
          <Text variant="caption" as="span" className="text-white/70">
            {GAMES.length} oyun
          </Text>
        </div>
        <div className="space-y-2 text-white">
          <Text variant="footnote" as="span" className="text-white/70">
            En değerli drop
          </Text>
          <Heading level="title-2" as="h3" className="text-white">
            {topItem.skin.name}
          </Heading>
          <Text variant="footnote" as="span" className="text-white/70">
            {featured.name} · {pct.toFixed(2)}% şans
          </Text>
        </div>
      </div>
    </Card>
  );
}

function FeaturedCases() {
  return (
    <section className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <Text variant="caption" as="span" className="uppercase tracking-wider text-[color:var(--color-accent)]">
            Öne çıkan
          </Text>
          <Heading level="title-2" as="h2" className="mt-1">
            Kasalar
          </Heading>
        </div>
        <Link
          href="/games/case-opening"
          className="inline-flex items-center gap-1 text-sm text-[color:var(--color-label-secondary)] hover:text-[color:var(--color-label-primary)]"
        >
          Tümünü gör
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
      <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {SEED_CASES.map((c) => (
          <li key={c.id}>
            <CaseCard caseConfig={c} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function GamesSection() {
  return (
    <section className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <Text variant="caption" as="span" className="uppercase tracking-wider text-[color:var(--color-accent)]">
            {PLAYABLE_GAMES.length} oynanabilir · {GAMES.length - PLAYABLE_GAMES.length} yakında
          </Text>
          <Heading level="title-2" as="h2" className="mt-1">
            Tüm oyunlar
          </Heading>
        </div>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {GAMES.map((game) => (
          <li key={game.slug}>
            <GameCard game={game} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function FeatureRow() {
  const features = [
    {
      icon: ShieldCheck,
      title: 'Provably Fair',
      body: 'Her round için server seed hash önceden yayınlanır. HMAC-SHA256 ile imzalanmış sonucu kendin doğrularsın.',
    },
    {
      icon: Sparkles,
      title: 'Apple-tuned UI',
      body: 'shadcn üzerine Apple HIG tabanlı tasarım sistemi — Sora typography, glass morphism, smooth motion.',
    },
    {
      icon: Zap,
      title: 'Edge-realtime',
      body: 'Cloudflare Durable Objects üzerinde milisaniye hassas oyun saati. Supabase Realtime ile fan-out.',
    },
  ];
  return (
    <section className="grid gap-6 md:grid-cols-3">
      {features.map((f) => (
        <Card key={f.title} variant="solid" padding="lg" radius="lg">
          <f.icon className="h-5 w-5 text-[color:var(--color-accent)]" aria-hidden />
          <Heading level="headline" as="h3" className="mt-3">
            {f.title}
          </Heading>
          <Text variant="footnote" className="mt-2">
            {f.body}
          </Text>
        </Card>
      ))}
    </section>
  );
}
