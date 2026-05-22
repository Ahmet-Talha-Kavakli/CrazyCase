'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { SkinThumbnail } from '@/components/skin/skin-thumbnail';
import { rarityColor, rarityLabel } from '@/lib/format';

export interface SpinnerSkin {
  id: string;
  name: string;
  weapon: string;
  rarity: string;
  imageUrl: string;
}

interface Props {
  pool: SpinnerSkin[];
  winningSkin: SpinnerSkin | null;
  isSpinning: boolean;
  onFinish: () => void;
}

const TILE_WIDTH = 168;
const TILE_GAP = 12;
const STEP = TILE_WIDTH + TILE_GAP;
const STRIP_LENGTH = 70;
const WINNING_INDEX = 60;
const SPIN_DURATION_MS = 6000;

export function CaseSpinner({ pool, winningSkin, isSpinning, onFinish }: Props) {
  const [strip, setStrip] = useState<SpinnerSkin[]>(() => buildInitialStrip(pool));
  const [translate, setTranslate] = useState(0);
  const [transition, setTransition] = useState<string>('none');
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isSpinning || winningSkin === null) return;

    setTranslate(0);
    setTransition('none');

    const nextStrip = buildStrip(pool, winningSkin);
    setStrip(nextStrip);

    const jitter = Math.floor(Math.random() * (STEP * 0.6) - STEP * 0.3);
    const container = containerRef.current;
    const containerWidth = container?.offsetWidth ?? 0;
    const centreOffset = containerWidth / 2 - TILE_WIDTH / 2;
    const targetX = -(WINNING_INDEX * STEP) + centreOffset + jitter;

    const start = requestAnimationFrame(() => {
      setTransition(
        `transform ${SPIN_DURATION_MS}ms cubic-bezier(0.08, 0.6, 0.16, 1)`,
      );
      setTranslate(targetX);
    });

    const finish = setTimeout(onFinish, SPIN_DURATION_MS + 200);

    return () => {
      cancelAnimationFrame(start);
      clearTimeout(finish);
    };
  }, [isSpinning, winningSkin, pool, onFinish]);

  return (
    <div
      ref={containerRef}
      className="relative h-56 w-full overflow-hidden rounded-[--radius-lg] bg-[color:var(--color-surface-tertiary)]"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-24 bg-gradient-to-r from-[color:var(--color-surface-tertiary)] via-[color:var(--color-surface-tertiary)]/80 to-transparent"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-24 bg-gradient-to-l from-[color:var(--color-surface-tertiary)] via-[color:var(--color-surface-tertiary)]/80 to-transparent"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-1/2 z-20 w-px -translate-x-1/2 bg-[color:var(--color-accent)] shadow-[0_0_24px_var(--color-accent)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-2 z-20 h-2 w-2 -translate-x-1/2 rotate-45 bg-[color:var(--color-accent)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute bottom-2 left-1/2 z-20 h-2 w-2 -translate-x-1/2 rotate-45 bg-[color:var(--color-accent)]"
      />

      <div
        className="flex h-full items-center py-4"
        style={{
          transform: `translateX(${translate}px)`,
          transition,
          gap: `${TILE_GAP}px`,
          paddingLeft: `${TILE_GAP}px`,
        }}
      >
        {strip.map((skin, idx) => (
          <SpinnerTile key={`${skin.id}-${idx}`} skin={skin} />
        ))}
      </div>
    </div>
  );
}

function SpinnerTile({ skin }: { skin: SpinnerSkin }) {
  const color = rarityColor(skin.rarity);
  return (
    <div
      className="flex shrink-0 flex-col rounded-[--radius-md] border bg-[color:var(--color-surface-secondary)]"
      style={{ width: `${TILE_WIDTH}px`, height: '180px', borderColor: `${color}44` }}
    >
      <div className="flex-1 px-1.5 pt-1.5">
        <SkinThumbnail skin={skin} size="xs" className="h-full" />
      </div>
      <div className="px-2 pb-2 pt-1">
        <div className="truncate text-[11px] font-medium text-[color:var(--color-label-primary)]">
          {skin.name}
        </div>
        <div
          className="truncate text-[9px] font-semibold uppercase tracking-wider"
          style={{ color }}
        >
          {rarityLabel(skin.rarity)}
        </div>
      </div>
    </div>
  );
}

function buildInitialStrip(pool: SpinnerSkin[]): SpinnerSkin[] {
  if (pool.length === 0) return [];
  return Array.from({ length: STRIP_LENGTH }, (_, i) => pool[i % pool.length]!);
}

function buildStrip(pool: SpinnerSkin[], winning: SpinnerSkin): SpinnerSkin[] {
  if (pool.length === 0) return [];
  const out: SpinnerSkin[] = [];
  for (let i = 0; i < STRIP_LENGTH; i++) {
    if (i === WINNING_INDEX) {
      out.push(winning);
    } else {
      out.push(pool[Math.floor(Math.random() * pool.length)]!);
    }
  }
  return out;
}
