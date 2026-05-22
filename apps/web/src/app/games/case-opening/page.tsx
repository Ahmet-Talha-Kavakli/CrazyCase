import type { Metadata } from 'next';
import { SEED_CASES } from '@crazycase/game-case-opening';
import { CaseCard } from '@/components/case';
import { Heading, Text } from '@/components/ui/typography';

export const metadata: Metadata = {
  title: 'Case Opening',
  description: 'Kasa aç, skinleri envanterine ekle. Provably Fair.',
};

export default function CaseOpeningHome() {
  return (
    <section className="space-y-8">
      <header className="space-y-2">
        <Heading level="title-1" as="h1">
          Case Opening
        </Heading>
        <Text className="max-w-2xl">
          Bir kasa seç, aç, skinin sana düşsün. Her round HMAC-SHA256 ile imzalanır — server seed
          önceden hash'i yayınlanır, sonra açılır. Sonucu kendin doğrulayabilirsin.
        </Text>
      </header>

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
