import type { Metadata } from 'next';
import { Target } from 'lucide-react';
import { Container, PageHeader } from '@/components/layout';
import { Badge } from '@/components/ui/badge';
import { QuestsView } from './quests-view';

export const metadata: Metadata = {
  title: 'Görevler',
  description: 'Günlük ve haftalık görevler — CC ve XP kazan, Battle Pass\'i hızlandır.',
};

export default function QuestsPage() {
  return (
    <Container width="wide" className="space-y-8 py-10">
      <PageHeader
        eyebrow={
          <Badge size="sm" tone="accent">
            <Target className="h-3 w-3" aria-hidden />
            Görevler
          </Badge>
        }
        title="Görevler"
        description="Günlük 3 + haftalık 2 görev. Tamamladıkça CC ve Battle Pass XP'si kazanırsın. Görevler her 24 saatte (günlük) ve her hafta (haftalık) otomatik dönüyor."
      />
      <QuestsView />
    </Container>
  );
}
