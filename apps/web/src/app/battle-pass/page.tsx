import type { Metadata } from 'next';
import { Container, PageHeader } from '@/components/layout';
import { Badge } from '@/components/ui/badge';
import { Sparkles } from 'lucide-react';
import { BattlePassView } from './battle-pass-view';

export const metadata: Metadata = {
  title: 'Battle Pass',
  description: 'Genesis Sezonu — 30 tier, free + premium ödüller. Bahis hacmiyle ilerle.',
};

export default function BattlePassPage() {
  return (
    <Container width="wide" className="space-y-8 py-10">
      <PageHeader
        eyebrow={
          <Badge size="sm" tone="accent">
            <Sparkles className="h-3 w-3" aria-hidden />
            Season 1 · Genesis
          </Badge>
        }
        title="Battle Pass"
        description="Genesis Sezonu — her bahis 1:1 XP. 30 tier'da ücretsiz ödüller ve premium track. Sezon 31 Temmuz 2026'a kadar."
      />
      <BattlePassView />
    </Container>
  );
}
