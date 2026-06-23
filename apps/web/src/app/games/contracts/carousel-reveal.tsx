'use client';

import { useEffect, useImperativeHandle, useMemo, useRef, useState, forwardRef } from 'react';
import { type UpgraderPoolItem, RARITY_META } from '@/lib/upgrader-pool.generated';

/**
 * Case-opening style horizontal carousel reveal.
 *
 * The strip contains a long shuffled sequence of skin tiles. When `spinTo`
 * is called, the strip translates leftward so that the target tile lands
 * under a static pointer line in the middle. cubic-bezier ease-out for the
 * classic "slow down and click into place" feel.
 */

export interface CarouselRevealHandle {
  spinTo(target: UpgraderPoolItem, durationMs?: number): Promise<void>;
  reset(): void;
}

interface Props {
  /** Pool to shuffle into the strip. */
  pool: UpgraderPoolItem[];
  /** Tile width in px. Default 140. */
  tileWidth?: number;
  onTick?: (progress: number) => void;
}

/** Total number of tiles in the strip. Long enough that the suspense feels real. */
const STRIP_LENGTH = 80;
/** Position of the winning tile in the strip (so we always have ~60+ tiles before it). */
const TARGET_INDEX = 70;
/** Idle position — tile that sits under the pointer when the strip is at rest. */
const IDLE_INDEX = 4;
/** Tile gap in px — keep in sync with CSS `gap` on .contracts-carousel__strip. */
const STRIP_GAP = 6;

export const CarouselReveal = forwardRef<CarouselRevealHandle, Props>(function CarouselReveal(
  { pool, tileWidth = 140, onTick },
  ref,
) {
  const stripRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);

  // Pre-build the strip once — kept in state so React renders the tiles
  // immediately. The ref-based version skipped the first render and left
  // the carousel viewport empty (visible black gap to the left of the
  // pointer) until the user triggered a spin.
  const [tiles, setTiles] = useState<UpgraderPoolItem[]>(() => {
    if (pool.length === 0) return [];
    const out: UpgraderPoolItem[] = [];
    for (let i = 0; i < STRIP_LENGTH; i++) {
      out.push(pool[Math.floor(Math.random() * pool.length)]!);
    }
    return out;
  });
  const tilesRef = useRef<UpgraderPoolItem[]>(tiles);
  // Keep ref in sync so spinTo() can mutate without re-rendering everything.
  useMemo(() => { tilesRef.current = tiles; }, [tiles]);
  // If pool arrives late, populate.
  useEffect(() => {
    if (tilesRef.current.length === 0 && pool.length > 0) {
      const out: UpgraderPoolItem[] = [];
      for (let i = 0; i < STRIP_LENGTH; i++) {
        out.push(pool[Math.floor(Math.random() * pool.length)]!);
      }
      setTiles(out);
    }
  }, [pool]);

  useImperativeHandle(ref, () => ({
    async spinTo(target, durationMs = 5200) {
      const strip = stripRef.current;
      if (!strip || tilesRef.current.length === 0) return;

      // Splice the winning skin into the target index via React state.
      setTiles((prev) => {
        const next = [...prev];
        next[TARGET_INDEX] = target;
        return next;
      });
      // Wait one frame so React commits the new tile.
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      await new Promise<void>((r) => requestAnimationFrame(() => r()));

      const container = strip.parentElement;
      if (!container) return;
      const containerWidth = container.clientWidth;
      const idleOffset = centerOffsetFor(IDLE_INDEX, tileWidth, containerWidth);
      const finalOffset = centerOffsetFor(TARGET_INDEX, tileWidth, containerWidth);

      cancelAnimationFrame(rafRef.current ?? 0);
      strip.style.transition = 'none';
      strip.style.transform = `translateX(${idleOffset}px)`;

      const t0 = performance.now();
      let lastTickStep = -1;

      await new Promise<void>((resolve) => {
        const tick = () => {
          const now = performance.now();
          const t = Math.min(1, (now - t0) / durationMs);
          // Strong ease-out — feels like the strip is decelerating into place.
          const e = cubicBezier(0.12, 0.68, 0.18, 0.99, t);
          const offset = idleOffset + (finalOffset - idleOffset) * e;
          strip.style.transform = `translateX(${offset}px)`;

          // Tick callback — emit a click sound at every wholeprice change.
          const step = Math.floor(Math.abs(offset) / tileWidth);
          if (step !== lastTickStep && onTick !== undefined && t < 0.97) {
            lastTickStep = step;
            onTick(t);
          }

          if (t < 1) {
            rafRef.current = requestAnimationFrame(tick);
          } else {
            strip.style.transform = `translateX(${finalOffset}px)`;
            resolve();
          }
        };
        rafRef.current = requestAnimationFrame(tick);
      });
    },
    reset() {
      cancelAnimationFrame(rafRef.current ?? 0);
      const strip = stripRef.current;
      if (!strip) return;
      const container = strip.parentElement;
      const idle = container
        ? centerOffsetFor(IDLE_INDEX, tileWidth, container.clientWidth)
        : 0;
      strip.style.transition = 'transform 360ms cubic-bezier(0.2, 1, 0.3, 1)';
      strip.style.transform = `translateX(${idle}px)`;
      window.setTimeout(() => {
        if (strip) strip.style.transition = '';
      }, 380);
    },
  }), [tileWidth, onTick]);

  // Place the strip at IDLE_INDEX so the carousel is filled left + right
  // of the pointer at rest. Re-run on resize to stay centered.
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const place = () => {
      const container = strip.parentElement;
      if (!container) return;
      const offset = centerOffsetFor(IDLE_INDEX, tileWidth, container.clientWidth);
      strip.style.transition = 'none';
      strip.style.transform = `translateX(${offset}px)`;
    };
    place();
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(rafRef.current ?? 0);
      window.removeEventListener('resize', place);
    };
  }, [tileWidth, tiles.length]);

  return (
    <div className="contracts-carousel">
      <div className="contracts-carousel__pointer" aria-hidden />
      <div className="contracts-carousel__viewport">
        <div ref={stripRef} className="contracts-carousel__strip">
          {tiles.map((item, i) => {
            const rarity = RARITY_META[item.rarity];
            return (
              <div
                key={i}
                className="contracts-carousel__tile"
                style={{
                  width: tileWidth,
                  background: `linear-gradient(160deg, ${rarity.color}22 0%, rgba(20,18,38,0.95) 70%)`,
                }}
              >
                <div className="contracts-carousel__bar" style={{ background: rarity.color }} />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.image} alt="" />
                <div className="contracts-carousel__name">{item.displayName.split(' | ')[1]?.split(' (')[0] ?? item.displayName}</div>
                <div className="contracts-carousel__price">${(item.priceCC / 100).toFixed(2)}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});

/**
 * Compute the translateX needed to center tile `index` under the pointer
 * (viewport center). Strip is positioned with `left: 0`, so tile N's center
 * sits at `N*(tileWidth+gap) + tileWidth/2` from the strip's left edge.
 */
function centerOffsetFor(index: number, tileWidth: number, containerWidth: number): number {
  const tileCenter = index * (tileWidth + STRIP_GAP) + tileWidth / 2;
  return containerWidth / 2 - tileCenter;
}

function cubicBezier(p1x: number, p1y: number, p2x: number, p2y: number, t: number): number {
  const cx_ = 3 * p1x;
  const bx_ = 3 * (p2x - p1x) - cx_;
  const ax_ = 1 - cx_ - bx_;
  const cy_ = 3 * p1y;
  const by_ = 3 * (p2y - p1y) - cy_;
  const ay_ = 1 - cy_ - by_;
  const sampleX = (s: number) => ((ax_ * s + bx_) * s + cx_) * s;
  const sampleY = (s: number) => ((ay_ * s + by_) * s + cy_) * s;
  const sampleDX = (s: number) => (3 * ax_ * s + 2 * bx_) * s + cx_;
  let s = t;
  for (let i = 0; i < 8; i++) {
    const x = sampleX(s) - t;
    const dx = sampleDX(s);
    if (Math.abs(dx) < 1e-6) break;
    s -= x / dx;
  }
  return sampleY(Math.max(0, Math.min(1, s)));
}
