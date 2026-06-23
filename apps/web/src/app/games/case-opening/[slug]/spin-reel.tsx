'use client';

import { useEffect, useRef, useState } from 'react';
import { isBigWin, RARITY_COLOR, RARITY_GLOW_RGB } from '../rarity';
import type { DropDTO } from './case-detail';
import { formatUsd } from '@/lib/format';

interface Props {
  drop: DropDTO;
  index: number;
  durationMs: number;
  startDelayMs: number;
  muted: boolean;
  onTick: (velocity: number) => void;
  onSpinDone: () => void;
  onSnap: () => void;
  onBuildupStart: () => void;
  onPegTick: (velocity: number) => void;
}

// Visual constants — match these in CSS for accurate translateX math.
const ITEM_WIDTH = 168;  // px, including gap
const ITEM_GAP = 8;
const POINTER_OFFSET = 0; // pointer at exact center

/**
 * SpinReel — server pre-built reel + winning index. We translate the reel
 * leftward such that `winningIndex` lands under the pointer.
 *
 * Animation profile:
 *  - 0..durationMs: easeOutQuint translate from offsetStart -> offsetEnd
 *  - Tick callbacks on item-pointer transitions (audio sync)
 *  - Buildup trigger at ~70% of duration (last ~1.8s)
 *  - Snap callback at duration end
 *
 * Multi-open: parent stacks multiple SpinReels vertically; each ticks
 * independently with its own startDelay offset.
 */
export function SpinReel({
  drop, index, durationMs, startDelayMs,
  onSpinDone, onSnap, onBuildupStart, onPegTick,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(800);
  const [phase, setPhase] = useState<'pre' | 'spinning' | 'snapped'>('pre');

  // Resize watcher
  useEffect(() => {
    const el = containerRef.current;
    if (el === null) return;
    const ro = new ResizeObserver(() => {
      setContainerWidth(el.clientWidth);
    });
    ro.observe(el);
    setContainerWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // Compute target translateX so that the winning item is centred on the pointer.
  const itemTotal = ITEM_WIDTH + ITEM_GAP;
  const pointerX = containerWidth / 2 + POINTER_OFFSET;
  // Position of the winning item's center in track space:
  const winCenterInTrack = drop.reelWinningIndex * itemTotal + ITEM_WIDTH / 2;
  // Add a small random jitter (±35% item width) so the pointer doesn't always
  // perfectly bisect — feels more "physical".
  const jitter = (((drop.nonce * 9301 + 49297) % 233280) / 233280 - 0.5) * (ITEM_WIDTH * 0.7);
  const targetTranslateX = pointerX - winCenterInTrack - jitter;
  // Start offset: ~6 viewport widths to the right so spin has runway
  const startTranslateX = pointerX - 0;

  // Drive animation via requestAnimationFrame so we can fire tick / buildup
  // hooks at precise frames.
  const rafIdRef = useRef<number | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const lastTickItemIdxRef = useRef<number>(-1);
  const buildupFiredRef = useRef(false);
  const snappedFiredRef = useRef(false);

  // Dramatic ease-out — sector-standard "near miss" curve.
  // (1 - (1-t)^7) covers ~75% of the distance in the first 35% of duration,
  // then crawls through the last ~2s. Combined with the near-miss reel build,
  // this creates the "oh-it's-almost-on-the-knife" anticipation loop.
  function easeOutDramatic(t: number): number {
    return 1 - Math.pow(1 - t, 7);
  }

  useEffect(() => {
    let cancelled = false;

    const startTimer = window.setTimeout(() => {
      if (cancelled) return;
      setPhase('spinning');
      const start = performance.now();
      startedAtRef.current = start;
      lastTickItemIdxRef.current = -1;
      buildupFiredRef.current = false;
      snappedFiredRef.current = false;

      const step = (now: number) => {
        if (cancelled) return;
        const elapsed = now - start;
        const t = Math.min(1, elapsed / durationMs);
        const eased = easeOutDramatic(t);
        const tx = startTranslateX + (targetTranslateX - startTranslateX) * eased;

        const track = trackRef.current;
        if (track !== null) {
          track.style.transform = `translate3d(${tx}px, 0, 0)`;
        }

        // Velocity is the derivative — 1 - 5(1-t)^4 (negative if past 1).
        const velocity = Math.max(0, 1 - Math.pow(1 - t, 4));

        // Tick: which item is currently under the pointer?
        // Pointer is at pointerX in container space. The item under it in
        // track-space coords is at (pointerX - tx).
        const cursorInTrack = pointerX - tx;
        const itemIdx = Math.floor(cursorInTrack / itemTotal);
        if (itemIdx !== lastTickItemIdxRef.current && itemIdx >= 0 && itemIdx < drop.reel.length) {
          lastTickItemIdxRef.current = itemIdx;
          // Velocity scales tick pitch
          onPegTick(velocity);
        }

        // Buildup: at 0.68 of duration — fires once
        if (!buildupFiredRef.current && t >= 0.68) {
          buildupFiredRef.current = true;
          onBuildupStart();
        }

        if (t < 1) {
          rafIdRef.current = requestAnimationFrame(step);
        } else {
          if (!snappedFiredRef.current) {
            snappedFiredRef.current = true;
            onSnap();
            setPhase('snapped');
            // Small delay before announcing reveal
            window.setTimeout(() => {
              if (!cancelled) onSpinDone();
            }, 250);
          }
        }
      };
      rafIdRef.current = requestAnimationFrame(step);
    }, startDelayMs);

    return () => {
      cancelled = true;
      if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current);
      window.clearTimeout(startTimer);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drop.dropId, containerWidth]);

  const winningColor = RARITY_COLOR[drop.skin.rarity];
  const winningRgb = RARITY_GLOW_RGB[drop.skin.rarity];
  const big = isBigWin(drop.skin.rarity);

  return (
    <div
      ref={containerRef}
      className="relative overflow-hidden rounded-[14px] border"
      style={{
        background: 'var(--color-surface-primary)',
        borderColor: 'var(--color-border-default)',
        height: 160,
      }}
    >
      {/* Edge fades */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-32"
        style={{ background: 'linear-gradient(to right, var(--color-surface-primary), transparent)' }}
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-32"
        style={{ background: 'linear-gradient(to left, var(--color-surface-primary), transparent)' }}
        aria-hidden
      />

      {/* Pointer line (centre) */}
      <div
        className="pointer-events-none absolute inset-y-2 left-1/2 z-20 w-[3px] -translate-x-1/2"
        style={{
          background: `linear-gradient(to bottom, transparent, ${phase === 'snapped' ? winningColor : 'var(--color-accent)'} 15%, ${phase === 'snapped' ? winningColor : 'var(--color-accent)'} 85%, transparent)`,
          boxShadow: `0 0 12px ${phase === 'snapped' ? winningColor : 'var(--color-accent)'}`,
          transition: 'background 200ms, box-shadow 200ms',
        }}
        aria-hidden
      />

      {/* Top/bottom triangles */}
      <div
        className="pointer-events-none absolute left-1/2 top-0 z-20 size-0 -translate-x-1/2"
        style={{
          borderLeft: '7px solid transparent',
          borderRight: '7px solid transparent',
          borderTop: `9px solid ${phase === 'snapped' ? winningColor : 'var(--color-accent)'}`,
        }}
        aria-hidden
      />
      <div
        className="pointer-events-none absolute bottom-0 left-1/2 z-20 size-0 -translate-x-1/2"
        style={{
          borderLeft: '7px solid transparent',
          borderRight: '7px solid transparent',
          borderBottom: `9px solid ${phase === 'snapped' ? winningColor : 'var(--color-accent)'}`,
        }}
        aria-hidden
      />

      {/* Track */}
      <div
        ref={trackRef}
        className="absolute inset-y-0 left-0 flex items-center will-change-transform"
        style={{
          gap: `${ITEM_GAP}px`,
          transform: `translate3d(${startTranslateX}px, 0, 0)`,
        }}
      >
        {drop.reel.map((s, i) => (
          <ReelItem
            key={`${i}-${s.id}`}
            skin={s}
            isWinning={i === drop.reelWinningIndex && phase === 'snapped'}
          />
        ))}
      </div>

      {/* Winning highlight overlay (post-snap) */}
      {phase === 'snapped' && (
        <div
          className="pointer-events-none absolute inset-0 z-[15]"
          style={{
            background: `radial-gradient(ellipse 200px 160px at 50% 50%, rgba(${winningRgb}, 0.35), transparent 70%)`,
            animation: 'reel-glow-pulse 1.2s ease-out',
          }}
          aria-hidden
        >
          <style jsx>{`
            @keyframes reel-glow-pulse {
              0% { opacity: 0; transform: scale(0.85); }
              40% { opacity: 1; transform: scale(1.05); }
              100% { opacity: 0.7; transform: scale(1); }
            }
          `}</style>
        </div>
      )}

      {/* Multi-open row label */}
      <div
        className="absolute left-3 top-3 z-30 rounded-[6px] px-2 py-0.5 text-[10px] font-bold tabular-nums"
        style={{
          background: 'rgba(20,25,35,0.50)',
          backdropFilter: 'blur(6px)',
          color: '#fff',
          letterSpacing: '0.08em',
        }}
      >
        #{index + 1}
      </div>

      {/* Bottom value chip (revealed) */}
      {phase === 'snapped' && (
        <div
          className="absolute bottom-3 left-1/2 z-30 -translate-x-1/2 rounded-[8px] px-3 py-1 text-[13px] font-extrabold tabular-nums"
          style={{
            background: 'rgba(20,25,35,0.78)',
            backdropFilter: 'blur(10px)',
            color: winningColor,
            boxShadow: big ? `0 4px 14px rgba(${winningRgb}, 0.45)` : 'none',
          }}
        >
          {formatUsd(BigInt(drop.valueCC))}
        </div>
      )}
    </div>
  );
}

function ReelItem({
  skin,
  isWinning,
}: {
  skin: DropDTO['reel'][number];
  isWinning: boolean;
}) {
  const color = RARITY_COLOR[skin.rarity];
  const rgb = RARITY_GLOW_RGB[skin.rarity];
  return (
    <div
      className="relative flex shrink-0 items-center justify-center rounded-[10px]"
      style={{
        width: 168,
        height: 132,
        background: `linear-gradient(180deg, rgba(${rgb}, 0.18) 0%, var(--color-surface-tertiary) 80%)`,
        border: `1px solid rgba(${rgb}, 0.35)`,
        boxShadow: isWinning ? `0 0 0 2px ${color}, 0 8px 24px rgba(${rgb}, 0.50)` : 'none',
        transition: isWinning ? 'all 200ms ease-out' : 'none',
        transform: isWinning ? 'scale(1.05)' : 'scale(1)',
      }}
    >
      {/* rarity stripe top */}
      <div
        className="absolute inset-x-2 top-0 h-[2px] rounded-full"
        style={{ background: color }}
        aria-hidden
      />
      {skin.imageUrl !== null ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={skin.imageUrl}
          alt=""
          className="max-h-[88px] max-w-[140px] object-contain"
          loading="lazy"
        />
      ) : null}
      {/* name */}
      <div
        className="absolute inset-x-2 bottom-1.5 truncate text-center text-[10px] font-semibold"
        style={{ color: 'var(--color-label-secondary)' }}
      >
        {skin.name}
      </div>
    </div>
  );
}
