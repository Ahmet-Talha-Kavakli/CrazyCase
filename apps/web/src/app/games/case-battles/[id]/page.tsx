import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getBattle, TIMINGS } from '@/lib/case-battle-room';
import { MatchRoom } from './match-room';

export const metadata: Metadata = {
  title: 'Case Battle',
};

export const dynamic = 'force-dynamic';

export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const battle = getBattle(id);
  if (!battle) notFound();
  return <MatchRoom initialBattle={battle} timings={TIMINGS} />;
}
