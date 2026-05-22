import type { Metadata } from 'next';
import { Trophy } from 'lucide-react';
import { Container, PageHeader } from '@/components/layout';
import { Badge } from '@/components/ui/badge';
import { LeaderboardView } from './leaderboard-view';

export const metadata: Metadata = {
  title: 'Liderlik',
  description: 'Tüm oyunlarda en çok kazananlar ve en yüksek çarpanlar.',
};

export default function LeaderboardsPage() {
  return (
    <Container width="wide" className="space-y-8 py-10">
      <PageHeader
        eyebrow={
          <Badge size="sm" tone="accent">
            <Trophy className="h-3 w-3" aria-hidden />
            Canlı liderlik
          </Badge>
        }
        title="Liderlik tablosu"
        description="Son 24 saat / 7 gün arası kazanan oyuncular. Sıralama canlı feed'den hesaplanır; her kazançtan ~2sn sonra burada görünür."
      />
      <LeaderboardView />
    </Container>
  );
}
