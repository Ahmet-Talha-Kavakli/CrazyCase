import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { RarityBadge } from '@/components/skin/rarity-badge';
import { ccToUsd, formatCC, rarityColor } from '@/lib/format';

interface CaseLike {
  id: string;
  slug: string;
  name: string;
  priceCC: bigint;
  imageUrl: string;
  pool: { weight: number; skin: { name: string; rarity: string; priceCC: bigint; imageUrl: string } }[];
}

export function CaseCard({ caseConfig }: { caseConfig: CaseLike }) {
  const topItem = caseConfig.pool.reduce((best, item) =>
    item.skin.priceCC > best.skin.priceCC ? item : best,
  );
  const topColor = rarityColor(topItem.skin.rarity);

  return (
    <Link href={`/games/case-opening/${caseConfig.slug}`} className="block">
      <Card variant="solid" padding="none" radius="lg" interactive className="group">
        <div
          className="relative aspect-[5/4] w-full overflow-hidden"
          style={{
            background: `radial-gradient(circle at 50% 30%, ${topColor}30, transparent 60%), linear-gradient(180deg, ${topColor}08, var(--color-surface-tertiary))`,
          }}
        >
          {caseConfig.imageUrl !== '' && (
            <Image
              src={caseConfig.imageUrl}
              alt={caseConfig.name}
              width={420}
              height={336}
              unoptimized
              className="absolute inset-0 m-auto h-[78%] w-auto max-w-[78%] object-contain drop-shadow-2xl transition-transform duration-500 ease-out group-hover:scale-105"
            />
          )}
        </div>
        <div className="border-t border-[color:var(--color-separator)] p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <Heading level="title-3" as="h2" className="truncate">
                {caseConfig.name}
              </Heading>
              <div className="mt-1.5 flex items-center gap-2">
                <RarityBadge rarity={topItem.skin.rarity} size="xs" />
                <Text variant="footnote" as="span" className="truncate">
                  {topItem.skin.name}
                </Text>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[17px] font-semibold tabular-nums text-[color:var(--color-label-primary)]">
                {formatCC(caseConfig.priceCC)}
                <span className="ml-1 text-[11px] font-normal text-[color:var(--color-label-tertiary)]">
                  CC
                </span>
              </div>
              <Text variant="caption" as="span" className="tabular-nums">
                {ccToUsd(caseConfig.priceCC)}
              </Text>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between text-[12px] text-[color:var(--color-label-tertiary)]">
            <span>{caseConfig.pool.length} skin</span>
            <span className="inline-flex items-center gap-1 font-medium text-[color:var(--color-accent)] opacity-0 transition-opacity duration-200 group-hover:opacity-100">
              Aç <ArrowRight className="h-3 w-3" aria-hidden />
            </span>
          </div>
        </div>
      </Card>
    </Link>
  );
}
