import type { Metadata } from 'next';
import { Crown, ShieldCheck, Sparkles, Star } from 'lucide-react';
import { Container, PageHeader } from '@/components/layout';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';

export const metadata: Metadata = {
  title: 'VIP',
  description: 'Bronze → Diamond. Toplam bahis hacmiyle ilerle, rakeback ve özel ayrıcalıklar aç.',
};

interface Tier {
  name: string;
  color: string;
  threshold: number; // CC wagered
  rakebackPct: number;
  benefits: string[];
}

const TIERS: Tier[] = [
  {
    name: 'Bronze',
    color: '#cd7f32',
    threshold: 0,
    rakebackPct: 5,
    benefits: ['Haftalık %5 rakeback', 'Saatlik free CC limiti +100', 'Discord rolü'],
  },
  {
    name: 'Silver',
    color: '#c0c0c0',
    threshold: 250_000,
    rakebackPct: 7,
    benefits: ['Haftalık %7 rakeback', 'Saatlik free CC limiti +250', 'Özel chat odası', 'Erken oyun erişimi'],
  },
  {
    name: 'Gold',
    color: '#ffd700',
    threshold: 1_000_000,
    rakebackPct: 10,
    benefits: [
      'Haftalık %10 rakeback',
      'Saatlik free CC limiti +500',
      'Özel kasalar',
      'Aylık bonus turnuva',
      'Discord Gold rolü',
    ],
  },
  {
    name: 'Platinum',
    color: '#e5e4e2',
    threshold: 5_000_000,
    rakebackPct: 12,
    benefits: [
      'Haftalık %12 rakeback',
      'Saatlik free CC limiti +1000',
      'Kişiye özel VIP yöneticisi',
      'Özel jackpot odası',
      'Aylık fiziksel hediye',
    ],
  },
  {
    name: 'Diamond',
    color: '#b9f2ff',
    threshold: 25_000_000,
    rakebackPct: 15,
    benefits: [
      'Haftalık %15 rakeback',
      'Saatlik free CC sınırsız',
      'Tüm kasalarda %5 ekstra drop',
      'Özel events',
      'Yıllık event davetiyesi',
    ],
  },
];

export default function VipPage() {
  return (
    <Container width="wide" className="space-y-8 py-10">
      <PageHeader
        eyebrow={
          <Badge size="sm" tone="accent">
            <Crown className="h-3 w-3" aria-hidden />
            VIP Programı
          </Badge>
        }
        title="VIP tier'ları"
        description="Toplam bahis hacmiyle ilerle. Her tier'da yüksek rakeback, daha hızlı saatlik free CC ve özel ayrıcalıklar aç. V1'de tier'lar gösterimde — V2'de gerçek bakiye/rakeback otomasyonu açılacak."
      />

      <ol className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {TIERS.map((tier, i) => (
          <li key={tier.name}>
            <TierCard tier={tier} index={i} />
          </li>
        ))}
      </ol>

      <Card variant="glass" padding="lg" radius="xl">
        <div className="grid gap-6 md:grid-cols-3">
          <Feature
            icon={<ShieldCheck className="h-5 w-5" aria-hidden />}
            title="Provably Fair"
            body="Her tier'da aynı açık-kaynak verifier — VIP statüsü matematiği değiştirmiyor, sadece yan ödülleri büyütüyor."
          />
          <Feature
            icon={<Star className="h-5 w-5" aria-hidden />}
            title="Otomatik upgrade"
            body="Tier eşiğini geçtiğin an sistem otomatik upgrade ediyor — manuel başvuru veya bekleme yok."
          />
          <Feature
            icon={<Sparkles className="h-5 w-5" aria-hidden />}
            title="Kalıcı seviye"
            body="Tier düşmüyor — bir kez Gold olduktan sonra hep Gold ve üstüsün. Yeni tier'lar açıldıkça otomatik yükseliyorsun."
          />
        </div>
      </Card>
    </Container>
  );
}

function TierCard({ tier, index }: { tier: Tier; index: number }) {
  return (
    <Card
      variant="solid"
      padding="lg"
      radius="lg"
      className="relative h-full overflow-hidden"
      style={{ borderColor: `${tier.color}55`, boxShadow: `0 0 0 1px ${tier.color}1f, 0 12px 32px ${tier.color}0d` }}
    >
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-24 opacity-30"
        style={{ background: `radial-gradient(circle at 50% 0%, ${tier.color}, transparent 70%)` }}
      />

      <div className="relative">
        <div className="flex items-center justify-between">
          <Badge color={tier.color} size="sm">
            <Crown className="h-3 w-3" aria-hidden />
            {tier.name}
          </Badge>
          <Text variant="caption" as="span">
            Tier {index + 1}
          </Text>
        </div>

        <div className="mt-4">
          <Heading level="title-3" as="h3">
            {tier.rakebackPct}% rakeback
          </Heading>
          <Text variant="footnote" className="mt-1">
            {tier.threshold === 0 ? 'Başlangıç tier — anında aktif.' : `${tier.threshold.toLocaleString('en-US')} CC bahis hacmi`}
          </Text>
        </div>

        <ul className="mt-4 space-y-1.5 text-[13px]">
          {tier.benefits.map((b) => (
            <li key={b} className="flex items-start gap-2 text-[color:var(--color-label-secondary)]">
              <span
                aria-hidden
                className="mt-1.5 inline-block h-1 w-1 shrink-0 rounded-full"
                style={{ background: tier.color }}
              />
              <span>{b}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function Feature({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div>
      <span className="flex h-9 w-9 items-center justify-center rounded-[--radius-md] bg-[color:var(--color-accent)]/15 text-[color:var(--color-accent)]">
        {icon}
      </span>
      <Heading level="headline" as="h3" className="mt-3 text-[15px]">
        {title}
      </Heading>
      <Text variant="footnote" className="mt-1 leading-relaxed">
        {body}
      </Text>
    </div>
  );
}
