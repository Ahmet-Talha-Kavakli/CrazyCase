import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/typography';
import { RarityBadge } from './rarity-badge';
import { SkinThumbnail } from './skin-thumbnail';
import { ccToUsd, formatCC } from '@/lib/format';

interface SkinLike {
  id: string;
  name: string;
  weapon: string;
  rarity: string;
  imageUrl: string;
  priceCC: bigint | string;
}

interface Props {
  skin: SkinLike;
  thumbnailSize?: 'xs' | 'sm' | 'md' | 'lg';
  caption?: string;
  showPrice?: boolean;
  className?: string;
}

export function SkinCard({ skin, thumbnailSize = 'sm', caption, showPrice = true, className }: Props) {
  const price = typeof skin.priceCC === 'string' ? BigInt(skin.priceCC) : skin.priceCC;
  const [weaponPart, namePart] = splitName(skin.name);
  return (
    <Card variant="tertiary" padding="sm" radius="md" className={className}>
      <SkinThumbnail skin={skin} size={thumbnailSize} />
      <div className="mt-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <RarityBadge rarity={skin.rarity} size="xs" />
          <Text variant="callout" className="mt-1 truncate font-medium">
            {weaponPart}
          </Text>
          <Text variant="footnote" className="truncate">
            {namePart}
          </Text>
        </div>
      </div>
      {showPrice && (
        <div className="mt-2 flex items-baseline justify-between gap-2">
          <Text variant="callout" as="span" className="font-semibold tabular-nums">
            {formatCC(price)}
            <span className="ml-1 text-[10px] font-normal text-[color:var(--color-label-tertiary)]">
              CC
            </span>
          </Text>
          <Text variant="caption" as="span" className="tabular-nums">
            {ccToUsd(price)}
          </Text>
        </div>
      )}
      {caption !== undefined && (
        <Text variant="caption" className="mt-1 truncate">
          {caption}
        </Text>
      )}
    </Card>
  );
}

function splitName(full: string): [string, string] {
  const idx = full.indexOf('|');
  if (idx === -1) return [full, ''];
  return [full.slice(0, idx).trim(), full.slice(idx + 1).trim()];
}
