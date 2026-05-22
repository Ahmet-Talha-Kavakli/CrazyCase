'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { rarityColor, rarityLabel } from '@/lib/format';

export interface SpinnerSkin {
  id: string;
  name: string;
  weapon: string;
  rarity: string;
}

interface Props {
  pool: SpinnerSkin[];
  winningSkin: SpinnerSkin | null;
  isSpinning: boolean;
  onFinish: () => void;
}

const TILE_WIDTH = 144;
const TILE_GAP = 8;
const STEP = TILE_WIDTH + TILE_GAP;
const STRIP_LENGTH = 60;
const WINNING_INDEX = 52;
const SPIN_DURATION_MS = 5400;

/**
 * Horizontal roulette. Builds a strip of TILES from the pool, with the winning
 * skin placed at a fixed late index, then translates the strip so the winner
 * lands under the centre pointer. CSS cubic-bezier deceleration only — no
 * runtime animation library required.
 */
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

    const jitter = Math.floor(Math.random() * (STEP * 0.7) - STEP * 0.35);
    const container = containerRef.current;
    const containerWidth = container?.offsetWidth ?? 0;
    const centreOffset = containerWidth / 2 - TILE_WIDTH / 2;
    const targetX = -(WINNING_INDEX * STEP) + centreOffset + jitter;

    const start = requestAnimationFrame(() => {
      setTransition(`transform ${SPIN_DURATION_MS}ms cubic-bezier(0.12, 0.62, 0.18, 1)`);
      setTranslate(targetX);
    });

    const finish = setTimeout(onFinish, SPIN_DURATION_MS + 120);

    return () => {
      cancelAnimationFrame(start);
      clearTimeout(finish);
    };
  }, [isSpinning, winningSkin, pool, onFinish]);

  return (
    <div
      ref={containerRef}
      className="relative h-44 w-full overflow-hidden rounded-[--radius-md] bg-[color:var(--color-surface-tertiary)]"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-[color:var(--color-surface-tertiary)] to-transparent"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-[color:var(--color-surface-tertiary)] to-transparent"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-1/2 z-20 w-0.5 -translate-x-1/2 bg-[color:var(--color-accent)]"
      />

      <div
        className="flex h-full items-center py-3"
        style={{
          transform: `translateX(${translate}px)`,
          transition,
          gap: `${TILE_GAP}px`,
          paddingLeft: `${TILE_GAP}px`,
        }}
      >
        {strip.map((skin, idx) => {
          const color = rarityColor(skin.rarity);
          return (
            <div
              key={`${skin.id}-${idx}`}
              className="flex h-[calc(100%-1rem)] shrink-0 flex-col justify-between rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] p-2"
              style={{ width: `${TILE_WIDTH}px` }}
            >
              <div
                className="aspect-[4/3] w-full rounded-[--radius-xs]"
                style={{
                  background: `radial-gradient(circle at 50% 40%, ${color}55, transparent 70%), var(--color-surface-primary)`,
                }}
              />
              <div className="mt-1.5 truncate text-[11px] font-medium text-[color:var(--color-label-primary)]">
                {skin.name}
              </div>
              <div
                className="truncate text-[9px] font-semibold uppercase tracking-wide"
                style={{ color }}
              >
                {rarityLabel(skin.rarity)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function buildInitialStrip(pool: SpinnerSkin[]): SpinnerSkin[] {
  if (pool.length === 0) return [];
  const out: SpinnerSkin[] = [];
  for (let i = 0; i < STRIP_LENGTH; i++) {
    out.push(pool[i % pool.length]!);
  }
  return out;
}

function buildStrip(pool: SpinnerSkin[], winning: SpinnerSkin): SpinnerSkin[] {
  if (pool.length === 0) return [];
  const out: SpinnerSkin[] = [];
  for (let i = 0; i < STRIP_LENGTH; i++) {
    if (i === WINNING_INDEX) {
      out.push(winning);
    } else {
      const pick = pool[Math.floor(Math.random() * pool.length)]!;
      out.push(pick);
    }
  }
  return out;
}
