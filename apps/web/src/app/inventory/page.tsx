import type { Metadata } from 'next';
import { Container, PageHeader } from '@/components/layout';
import { InventoryList } from './inventory-list';

export const metadata: Metadata = {
  title: 'Envanter',
  description: 'Kazandığın CS2 skinleri.',
};

export default function InventoryPage() {
  return (
    <Container width="wide" className="py-10">
      <PageHeader
        title="Envanter"
        description="Kazandığın tüm skinler burada. V1'de skinler hesabında kalır — V2'de Steam ile çekebileceksin."
      />
      <div className="mt-10">
        <InventoryList />
      </div>
    </Container>
  );
}
