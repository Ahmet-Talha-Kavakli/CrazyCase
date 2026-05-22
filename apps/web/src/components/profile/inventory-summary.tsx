'use client';

import Link from 'next/link';
import { ArrowRight, Package } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Button } from '@/components/ui/button';
import { ccToUsd, formatCC } from '@/lib/format';

interface Props {
  inventoryCount: number;
  inventoryValueCC: bigint;
}

export function InventorySummary({ inventoryCount, inventoryValueCC }: Props) {
  return (
    <Card variant="solid" padding="md" radius="lg" className="flex items-center gap-4">
      <span className="flex h-10 w-10 items-center justify-center rounded-[--radius-md] bg-[color:var(--color-accent)]/15 text-[color:var(--color-accent)]">
        <Package className="h-5 w-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <Heading level="headline" as="h3" className="text-[15px]">
          Envanter
        </Heading>
        <Text variant="footnote" className="tabular-nums">
          {inventoryCount} skin · {formatCC(inventoryValueCC)} CC ({ccToUsd(inventoryValueCC)})
        </Text>
      </div>
      <Link href="/inventory">
        <Button variant="secondary" size="sm" rightIcon={<ArrowRight className="h-4 w-4" aria-hidden />}>
          Aç
        </Button>
      </Link>
    </Card>
  );
}
