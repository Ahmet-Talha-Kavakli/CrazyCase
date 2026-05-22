import type { Metadata } from 'next';
import { Gift } from 'lucide-react';
import { Container, PageHeader } from '@/components/layout';
import { Badge } from '@/components/ui/badge';
import { RewardsView } from './rewards-view';

export const metadata: Metadata = {
  title: 'Ödüller',
  description: 'Saatlik free CC, günlük free case, rakeback, başarımlar.',
};

export default function RewardsPage() {
  return (
    <Container width="wide" className="space-y-8 py-10">
      <PageHeader
        eyebrow={
          <Badge size="sm" tone="accent">
            <Gift className="h-3 w-3" aria-hidden />
            Ödüller
          </Badge>
        }
        title="Ödüller"
        description="Saatlik free CC, günlük free case ve düzenli oyun kayıplarının %5-15'i rakeback olarak iade. V1 free-play modunda her şey CC olarak akıyor."
      />
      <RewardsView />
    </Container>
  );
}
