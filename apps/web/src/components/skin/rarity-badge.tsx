import { Badge, type BadgeProps } from '@/components/ui/badge';
import { rarityColor, rarityLabel } from '@/lib/format';

interface Props extends Omit<BadgeProps, 'color' | 'children'> {
  rarity: string;
  showLabel?: boolean;
}

export function RarityBadge({ rarity, showLabel = true, ...rest }: Props) {
  return (
    <Badge color={rarityColor(rarity)} {...rest}>
      {showLabel ? rarityLabel(rarity) : null}
    </Badge>
  );
}
