'use client';

import { useEffect } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { SkinCard } from '@/components/skin';
import { Text } from '@/components/ui/typography';
import { useWallet } from '@/lib/store';
import { formatCC } from '@/lib/format';

export function InventoryList() {
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const inventory = useWallet((s) => s.inventory);
  const sellInventoryItem = useWallet((s) => s.sellInventoryItem);

  useEffect(() => {
    initialiseIfNeeded();
  }, [initialiseIfNeeded]);

  if (inventory.length === 0) {
    return (
      <Card variant="outlined" padding="xl" radius="lg" className="border-dashed text-center">
        <Text>Henüz skin yok. Bir kasa açtığında buraya gelirler.</Text>
      </Card>
    );
  }

  return (
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {inventory.map((item) => {
        const price = BigInt(item.skin.priceCC as unknown as string);
        return (
          <li key={item.instanceId}>
            <SkinCard skin={item.skin} thumbnailSize="md" />
            <Button
              variant="secondary"
              size="sm"
              fullWidth
              onClick={() => sellInventoryItem(item.instanceId)}
              className="mt-2"
            >
              Sat — {formatCC(price)} CC
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
