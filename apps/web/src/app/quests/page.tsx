import type { Metadata } from 'next';
import { QuestsView } from './quests-view';

export const metadata: Metadata = {
  title: 'Görevler · CrazyCase',
  description: 'Günlük ve haftalık görevler — bakiye, free spin ve case anahtarları kazan.',
};

export default function QuestsPage() {
  return <QuestsView />;
}
