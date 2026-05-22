import type { Metadata } from 'next';
import { BalanceBar } from '@/components/balance-bar';
import { InventoryList } from './inventory-list';

export const metadata: Metadata = {
  title: 'Inventory',
  description: 'Kazandığın skinler.',
};

export default function InventoryPage() {
  return (
    <main className="mx-auto max-w-7xl px-6">
      <BalanceBar />
      <h1 className="mt-4 text-3xl font-bold tracking-tight text-[color:var(--color-label-primary)]">
        Envanter
      </h1>
      <p className="mt-2 text-[color:var(--color-label-secondary)]">
        Kazandığın tüm skinler burada. V1'de skinler hesabında durur — V2'de Steam ile çekebileceksin.
      </p>
      <div className="mt-8">
        <InventoryList />
      </div>
    </main>
  );
}
