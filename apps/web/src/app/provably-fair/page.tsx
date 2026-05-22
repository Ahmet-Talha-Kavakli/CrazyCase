import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Box, Github, Hash, KeyRound, ShieldCheck, TrendingUp } from 'lucide-react';
import { Container, PageHeader } from '@/components/layout';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';

export const metadata: Metadata = {
  title: 'Provably Fair',
  description:
    'CrazyCase her round için HMAC-SHA256 ile imzalı sonuç üretir. Her şey tarayıcında doğrulanabilir, açık-kaynak verifier ile.',
};

const STEPS = [
  {
    icon: KeyRound,
    title: 'Server seed üretilir',
    body: 'Round başlamadan önce server 32-byte kriptografik rastgele bir seed üretir. Bu seed gizli kalır.',
  },
  {
    icon: Hash,
    title: 'Hash önceden yayınlanır',
    body: 'Server, SHA-256(serverSeed) hash\'ini round başlamadan ÖNCE sana gönderir. Bu, server\'ın sonuç üzerinde manipülasyon yapamayacağının garantisi.',
  },
  {
    icon: ShieldCheck,
    title: 'HMAC ile sonuç hesaplanır',
    body: 'Round bittiğinde sonuç şu formülle hesaplanır: HMAC_SHA256(serverSeed, "${clientSeed}:${nonce}"). Her oyunun kendi outcome mapper\'ı bu hex çıktıyı işler.',
  },
  {
    icon: TrendingUp,
    title: 'Server seed reveal edilir',
    body: 'Round biter bitmez server seed açıklanır. SHA-256(revealedSeed) === yayınlanan hash olduğunu kendin kontrol edebilirsin. Aynı (seed, client, nonce) ile aynı sonucu üretirsin.',
  },
] as const;

const GAMES = [
  {
    slug: 'case-opening',
    name: 'Case Opening',
    formula: 'rngHex → uniform float [0,1) → cumulative weight selection over case pool',
    note: 'İlk 4 byte uniform float\'a dönüştürülür, kasanın ağırlık toplamına göre kazanılan skin seçilir. Sıra önemli — verifier aynı sırada walk\'lamalı.',
    accent: 'var(--color-accent)',
  },
  {
    slug: 'crash',
    name: 'Crash',
    formula:
      'h = parseInt(rngHex[0..12], 16); h % 33 === 0 → 1.00× (house edge); else floor(2^52/(2^52−h) × 100)/100',
    note:
      'Endüstri standardı formül — Stake, BC.Game, Roobet ve çoğu CS:GO sitesi aynısını kullanıyor. 33\'lük modulo ile ~3% house edge.',
    accent: 'var(--color-system-green)',
  },
] as const;

export default function ProvablyFairPage() {
  return (
    <Container width="base" className="space-y-12 py-12">
      <PageHeader
        eyebrow={
          <Badge size="sm" tone="accent">
            <ShieldCheck className="h-3 w-3" aria-hidden />
            Açık-kaynak doğrulama
          </Badge>
        }
        title="Provably Fair"
        description="CrazyCase'de her round HMAC-SHA256 ile imzalanır. Server seed önceden hash'i yayınlanır, sonra açılır. Sonucu sen kendi tarayıcında doğrularsın — bize güvenmek zorunda değilsin."
        actions={
          <div className="flex gap-2">
            <Link href="/verify">
              <Button variant="primary" rightIcon={<ArrowRight className="h-4 w-4" aria-hidden />}>
                Round doğrula
              </Button>
            </Link>
            <Link href="https://github.com/crazycase/verifier" target="_blank" rel="noreferrer">
              <Button variant="secondary" leftIcon={<Github className="h-4 w-4" aria-hidden />}>
                Verifier kaynak kodu
              </Button>
            </Link>
          </div>
        }
      />

      <section className="space-y-4">
        <Heading level="title-3" as="h2">
          Nasıl çalışır
        </Heading>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {STEPS.map((step, i) => (
            <Card key={step.title} variant="solid" padding="lg" radius="lg">
              <div className="flex items-start gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[--radius-md] bg-[color:var(--color-accent)]/15 text-[color:var(--color-accent)]">
                  <step.icon className="h-5 w-5" aria-hidden />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Heading level="headline" as="h3" className="text-[15px]">
                      {step.title}
                    </Heading>
                    <Badge size="xs" tone="neutral">
                      Adım {i + 1}
                    </Badge>
                  </div>
                  <Text variant="footnote" className="mt-1.5 leading-relaxed">
                    {step.body}
                  </Text>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <Heading level="title-3" as="h2">
          Oyun bazında formüller
        </Heading>
        <div className="space-y-3">
          {GAMES.map((game) => (
            <Card key={game.slug} variant="solid" padding="lg" radius="lg">
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-[--radius-md]"
                  style={{ background: `${game.accent}1a`, color: game.accent }}
                >
                  <Box className="h-4 w-4" aria-hidden />
                </span>
                <Heading level="headline" as="h3">
                  {game.name}
                </Heading>
                <Link
                  href={`/games/${game.slug}`}
                  className="ml-auto inline-flex items-center gap-1 text-sm text-[color:var(--color-label-secondary)] hover:text-[color:var(--color-label-primary)]"
                >
                  Oyna <ArrowRight className="h-3 w-3" aria-hidden />
                </Link>
              </div>
              <div className="mt-4 rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] p-3 font-mono text-[12px] text-[color:var(--color-label-primary)]">
                {game.formula}
              </div>
              <Text variant="footnote" className="mt-2 leading-relaxed">
                {game.note}
              </Text>
            </Card>
          ))}
        </div>
      </section>

      <section>
        <Card variant="glass" padding="lg" radius="xl">
          <Heading level="title-3" as="h2">
            Açık-kaynak verifier
          </Heading>
          <Text className="mt-2">
            Her round'u tarayıcında doğrulayabilirsin —{' '}
            <Link href="/verify" className="text-[color:var(--color-accent)] underline-offset-4 hover:underline">
              /verify
            </Link>
            {' '}sayfasında HMAC ve oyun-spesifik mapper birebir aynı algoritma ile çalışır. Backend'e tek bir
            istek bile gitmiyor. Verifier kütüphanesini npm üzerinden de tek başına kullanabilirsin:
          </Text>
          <pre className="mt-4 overflow-x-auto rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] p-4 font-mono text-[12px] text-[color:var(--color-label-primary)]">
{`npm install @crazycase/verifier

import { verifyRound, crashMultiplier } from '@crazycase/verifier';

const { valid, rngRaw } = await verifyRound({
  serverSeed: '...', serverSeedHash: '...',
  clientSeed: 'round-42', nonce: 42,
});

if (valid) {
  console.log('Crash point:', crashMultiplier(rngRaw));
}`}
          </pre>
        </Card>
      </section>
    </Container>
  );
}
