import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SEED_CASES_BY_SLUG } from '@crazycase/game-case-opening';
import { CaseRoom } from './case-room';

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const c = SEED_CASES_BY_SLUG[slug];
  if (!c) return { title: 'Case Opening' };
  return { title: c.name };
}

export default async function CasePage({ params }: Props) {
  const { slug } = await params;
  const caseConfig = SEED_CASES_BY_SLUG[slug];
  if (!caseConfig) notFound();

  const serialised = {
    id: caseConfig.id,
    slug: caseConfig.slug,
    name: caseConfig.name,
    priceCC: caseConfig.priceCC.toString(),
    imageUrl: caseConfig.imageUrl,
    pool: caseConfig.pool.map((item) => ({
      weight: item.weight,
      skin: {
        ...item.skin,
        priceCC: item.skin.priceCC.toString(),
      },
    })),
  };

  return <CaseRoom caseConfig={serialised} />;
}
