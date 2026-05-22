'use client';

import Image from 'next/image';
import { useState, type CSSProperties } from 'react';
import { cn } from '@crazycase/ui/lib/cn';
import { rarityColor } from '@/lib/format';

interface SkinLike {
  name: string;
  rarity: string;
  imageUrl: string;
}

interface Props {
  skin: SkinLike;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZES: Record<NonNullable<Props['size']>, { wrapper: string; img: number; ratio: string }> = {
  xs: { wrapper: 'p-1.5', img: 64, ratio: '16/10' },
  sm: { wrapper: 'p-2', img: 128, ratio: '4/3' },
  md: { wrapper: 'p-3', img: 192, ratio: '4/3' },
  lg: { wrapper: 'p-4', img: 256, ratio: '4/3' },
};

export function SkinThumbnail({ skin, size = 'md', className }: Props) {
  const [loaded, setLoaded] = useState(false);
  const dims = SIZES[size];
  const color = rarityColor(skin.rarity);

  const bgStyle: CSSProperties = {
    background: `radial-gradient(circle at 50% 35%, ${color}55, transparent 65%), linear-gradient(180deg, ${color}10, transparent 70%), var(--color-surface-secondary)`,
  };

  const railStyle: CSSProperties = {
    background: `linear-gradient(90deg, transparent, ${color} 50%, transparent)`,
  };

  return (
    <div
      className={cn(
        'relative w-full overflow-hidden rounded-[--radius-sm]',
        dims.wrapper,
        className,
      )}
      style={{ aspectRatio: dims.ratio, ...bgStyle }}
    >
      <Image
        src={skin.imageUrl}
        alt={skin.name}
        width={dims.img * 2}
        height={Math.round(dims.img * 2 * 0.75)}
        loading="lazy"
        unoptimized
        className={cn(
          'absolute inset-0 m-auto h-[80%] w-auto max-w-[88%] object-contain transition-opacity duration-300',
          loaded ? 'opacity-100' : 'opacity-0',
        )}
        style={{ filter: `drop-shadow(0 6px 18px ${color}55)` }}
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(true)}
      />
      <span
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-[2px]"
        style={railStyle}
      />
    </div>
  );
}
