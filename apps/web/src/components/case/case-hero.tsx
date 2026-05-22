import Image from 'next/image';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { RarityBadge } from '@/components/skin/rarity-badge';
import { ccToUsd, formatCC, rarityColor } from '@/lib/format';

interface Props {
  name: string;
  imageUrl: string;
  priceCC: bigint;
  poolSize: number;
  topSkinName: string;
  topSkinRarity: string;
}

export function CaseHero({ name, imageUrl, priceCC, poolSize, topSkinName, topSkinRarity }: Props) {
  const color = rarityColor(topSkinRarity);
  return (
    <Card variant="glass" padding="lg" radius="xl" className="flex flex-col gap-6 md:flex-row md:items-center">
      <div
        className="relative aspect-square w-full max-w-[260px] shrink-0 overflow-hidden rounded-[--radius-lg]"
        style={{
          background: `radial-gradient(circle at 50% 30%, ${color}40, transparent 65%), var(--color-surface-tertiary)`,
        }}
      >
        {imageUrl !== '' && (
          <Image
            src={imageUrl}
            alt={name}
            width={520}
            height={520}
            unoptimized
            className="absolute inset-0 m-auto h-[78%] w-auto max-w-[78%] object-contain drop-shadow-2xl"
          />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <Heading level="title-1" as="h1">
          {name}
        </Heading>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <RarityBadge rarity={topSkinRarity} size="sm" />
          <Text variant="callout" as="span">
            Top drop: <span className="font-medium text-[color:var(--color-label-primary)]">{topSkinName}</span>
          </Text>
        </div>
        <div className="mt-6 flex items-baseline gap-4">
          <div>
            <div className="text-[40px] font-bold leading-none tabular-nums text-[color:var(--color-label-primary)]">
              {formatCC(priceCC)}
              <span className="ml-2 text-[16px] font-medium text-[color:var(--color-label-tertiary)]">CC</span>
            </div>
            <Text variant="footnote" className="mt-1">
              ≈ {ccToUsd(priceCC)} · {poolSize} skin
            </Text>
          </div>
        </div>
      </div>
    </Card>
  );
}
