import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@clerk/nextjs/server';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';
import { listUserInventory, type InventoryListResult } from '@/lib/inventory';
import { InventoryView } from './inventory-view';

export const metadata: Metadata = {
  title: 'Envanter · CrazyCase',
  description: 'Kazandığın CS2 skinleri — sat, kilitli olanları gör, V2\'de Steam\'e çek.',
};

export const dynamic = 'force-dynamic';

export default async function InventoryPage() {
  const { userId } = await auth();
  if (!userId) redirect('/sign-in?redirect_url=/inventory');

  const user = await getOrCreateCurrentUser();
  // Initial fetch: ALL non-terminal rows, newest first. Client takes over
  // filtering / sorting / search from here on without round-trips.
  const initial: InventoryListResult = await listUserInventory({
    userId: user.id,
    status: 'all',
    limit: 500,
    offset: 0,
    sort: 'newest',
  });

  return <InventoryView initial={initial} username={user.username} />;
}
