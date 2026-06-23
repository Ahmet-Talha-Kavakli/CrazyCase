'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { RARITY_COLOR, RARITY_GLOW_RGB, isBigWin } from '../../case-opening/rarity';
import { sfxBuildup, sfxReveal, sfxSnap, sfxSpinStart, sfxTick } from '../../case-opening/case-audio';
import type { BattleRoundSerialised } from '@/lib/case-battle-room';
import { formatUsd } from '@/lib/format';

interface Props {
  pull: BattleRoundSerialised['pulls'][number];
  /** Absolute epoch ms when this reel should begin spinning. */
  startsAt: number;
  /** How long the spin animation runs. */
  durationMs: number;
  /** Compact mode for many-player layouts (3v3, group). */
  compact?: boolean;
  /** True ONLY for the first (leftmost) slot — drives audio so we don't 4× overlap. */
  drivesAudio?: boolean;
}

const ITEM_HEIGHT = 132;
const ITEM_GAP = 8;
const ITEM_TOTAL = ITEM_HEIGHT + ITEM_GAP;

/**
 * BattleReel — VERTICAL CSGORoll/KeyDrop-style spinner.
 *
 *  - Tüm reel'ler aynı `startsAt`'ı paylaşır; pointer çizgisine senkron iner.
 *  - Wall-clock RAF — HMR/blur desync'i önler.
 *  - Sadece sol slot ses çalar (drivesAudio=true).
 */
export function BattleReel({ pull, startsAt, durationMs, compact, drivesAudio }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [containerHeight, setContainerHeight] = useState(420);
  const [phase, setPhase] = useState<'pre' | 'spinning' | 'snapped'>('pre');

  // Height — observed via RO. Set on mount synchronously to avoid 1-frame jump.
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (el === null) return;
    setContainerHeight(el.clientHeight);
    const ro = new ResizeObserver(() => setContainerHeight(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Place track immediately so the runway is visible before spin starts.
  useLayoutEffect(() => {
    const t = trackRef.current;
    if (t === null) return;
    // Runway start: track translated downward so reel scrolls up during spin.
    t.style.transform = `translate3d(0,${containerHeight / 2}px,0)`;
  }, [containerHeight]);

  // Animation loop — wall-clock driven, owns the start/finish lifecycle.
  useEffect(() => {
    let raf: number | null = null;
    let cancelled = false;
    let spinStarted = false;
    let buildupFired = false;
    let snapFired = false;
    let lastTickIdx = -1;

    const pointerY = containerHeight / 2;
    const winCenterInTrack = pull.reelWinningIndex * ITEM_TOTAL + ITEM_HEIGHT / 2;
    // Deterministic per-pull jitter so the pointer doesn't always perfectly bisect.
    const jitterSeed = pull.reel.length + pull.reelWinningIndex + pull.slot;
    const jitter = (((jitterSeed * 9301 + 49297) % 233280) / 233280 - 0.5) * (ITEM_HEIGHT * 0.5);
    const targetTy = pointerY - winCenterInTrack - jitter;
    const startTy = pointerY;

    const setTy = (ty: number) => {
      const t = trackRef.current;
      if (t !== null) t.style.transform = `translate3d(0,${ty}px,0)`;
    };

    const step = () => {
      if (cancelled) return;
      const now = Date.now();
      const elapsed = now - startsAt;

      if (elapsed < 0) {
        setTy(startTy);
        raf = requestAnimationFrame(step);
        return;
      }

      if (!spinStarted) {
        spinStarted = true;
        if (drivesAudio) sfxSpinStart();
        setPhase('spinning');
      }

      const tNorm = Math.min(1, elapsed / durationMs);
      // easeOutDramatic: ~75% in first 35% of time, then crawls.
      const eased = 1 - Math.pow(1 - tNorm, 7);
      const ty = startTy + (targetTy - startTy) * eased;
      setTy(ty);

      // Tick on each new item passing under the pointer; velocity scales pitch.
      const velocity = Math.max(0, 1 - Math.pow(1 - tNorm, 4));
      const cursorInTrack = pointerY - ty;
      const itemIdx = Math.floor(cursorInTrack / ITEM_TOTAL);
      if (itemIdx !== lastTickIdx && itemIdx >= 0 && itemIdx < pull.reel.length) {
        lastTickIdx = itemIdx;
        if (drivesAudio) sfxTick(velocity);
      }

      // Buildup riser at 70% of duration — only fires once.
      if (!buildupFired && tNorm >= 0.68) {
        buildupFired = true;
        if (drivesAudio) sfxBuildup(Math.max(0.4, durationMs * 0.001 * 0.3));
      }

      if (tNorm < 1) {
        raf = requestAnimationFrame(step);
        return;
      }

      // Snap
      if (!snapFired) {
        snapFired = true;
        setPhase('snapped');
        if (drivesAudio) {
          sfxSnap();
          window.setTimeout(() => sfxReveal(pull.skinRarity), 180);
        }
      }
    };

    raf = requestAnimationFrame(step);
    return () => {
      cancelled = true;
      if (raf !== null) cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerHeight, startsAt, durationMs, pull.reelWinningIndex, pull.slot]);

  const winColor = RARITY_COLOR[pull.skinRarity];
  const winRgb = RARITY_GLOW_RGB[pull.skinRarity];
  const big = isBigWin(pull.skinRarity);

  // Compact: dar slot layout'larında reel biraz daha dar olur. Yine de dikey.
  const minHeight = compact ? 280 : 380;

  return (
    <div
      ref={containerRef}
      className="relative w-full overflow-hidden rounded-[12px] border"
      style={{
        background: 'var(--color-surface-primary)',
        borderColor: phase === 'snapped' ? winColor : 'var(--color-border-default)',
        minHeight,
        height: '100%',
        transition: 'border-color 200ms',
      }}
    >
      {/* Edge fades (top + bottom for vertical reel) */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 z-10 h-16"
        style={{ background: 'linear-gradient(to bottom, var(--color-surface-primary), transparent)' }}
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-16"
        style={{ background: 'linear-gradient(to top, var(--color-surface-primary), transparent)' }}
        aria-hidden
      />

      {/* Pointer — horizontal line across reel, with side triangles */}
      <div
        className="pointer-events-none absolute inset-x-1 top-1/2 z-20 h-[2px] -translate-y-1/2"
        style={{
          background: `linear-gradient(to right, transparent, ${phase === 'snapped' ? winColor : 'var(--color-accent)'} 15%, ${phase === 'snapped' ? winColor : 'var(--color-accent)'} 85%, transparent)`,
          boxShadow: `0 0 10px ${phase === 'snapped' ? winColor : 'var(--color-accent)'}`,
          transition: 'all 200ms',
        }}
        aria-hidden
      />
      <div
        className="pointer-events-none absolute left-0 top-1/2 z-20 size-0 -translate-y-1/2"
        style={{
          borderTop: '6px solid transparent',
          borderBottom: '6px solid transparent',
          borderLeft: `8px solid ${phase === 'snapped' ? winColor : 'var(--color-accent)'}`,
        }}
        aria-hidden
      />
      <div
        className="pointer-events-none absolute right-0 top-1/2 z-20 size-0 -translate-y-1/2"
        style={{
          borderTop: '6px solid transparent',
          borderBottom: '6px solid transparent',
          borderRight: `8px solid ${phase === 'snapped' ? winColor : 'var(--color-accent)'}`,
        }}
        aria-hidden
      />

      {/* Track — vertical column of items */}
      <div
        ref={trackRef}
        className="absolute inset-x-0 top-0 flex flex-col items-center will-change-transform"
        style={{ gap: `${ITEM_GAP}px` }}
      >
        {pull.reel.map((s, i) => {
          const color = RARITY_COLOR[s.rarity];
          const rgb = RARITY_GLOW_RGB[s.rarity];
          const isWin = i === pull.reelWinningIndex && phase === 'snapped';
          return (
            <div
              key={`${i}-${s.id}`}
              className="relative flex w-[calc(100%-12px)] shrink-0 flex-col items-center justify-center rounded-[10px]"
              style={{
                height: ITEM_HEIGHT,
                background: `linear-gradient(180deg, rgba(${rgb},0.18) 0%, var(--color-surface-tertiary) 80%)`,
                border: `1px solid rgba(${rgb},0.35)`,
                boxShadow: isWin ? `0 0 0 2px ${color}, 0 6px 20px rgba(${rgb},0.6)` : 'none',
                transform: isWin ? 'scale(1.04)' : 'scale(1)',
                transition: isWin ? 'all 220ms cubic-bezier(0.34,1.56,0.64,1)' : 'none',
              }}
            >
              {/* Top rarity bar */}
              <div
                className="absolute inset-x-3 top-0 h-[2px] rounded-full"
                style={{ background: color }}
                aria-hidden
              />
              {s.imageUrl !== null && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={s.imageUrl}
                  alt=""
                  className="max-h-[78px] max-w-[80%] object-contain"
                  loading="lazy"
                />
              )}
              <div
                className="absolute inset-x-2 bottom-1.5 truncate text-center text-[10px] font-semibold"
                style={{ color: 'var(--color-label-secondary)' }}
              >
                {s.name}
              </div>
            </div>
          );
        })}
      </div>

      {/* Snap glow overlay */}
      {phase === 'snapped' && (
        <>
          <div
            className="pointer-events-none absolute inset-0 z-[15]"
            style={{
              background: `radial-gradient(ellipse 200px 130px at 50% 50%, rgba(${winRgb},0.35), transparent 70%)`,
              animation: 'cb-reel-glow 1.2s ease-out',
            }}
            aria-hidden
          />
          {big && (
            <div className="pointer-events-none absolute inset-0 z-[16]" aria-hidden>
              {[0, 60, 120, 180, 240, 300].map((deg) => (
                <span
                  key={deg}
                  className="absolute left-1/2 top-1/2 block size-1.5 rounded-full"
                  style={{
                    background: winColor,
                    boxShadow: `0 0 8px ${winColor}`,
                    transform: `translate(-50%,-50%) rotate(${deg}deg) translateY(-70px)`,
                    animation: `cb-sparkle 900ms ${deg * 2}ms ease-out forwards`,
                    opacity: 0,
                  }}
                />
              ))}
            </div>
          )}
        </>
      )}

      {/* Value chip — sağ alt köşede sabit, snap olunca görünür */}
      {phase === 'snapped' && (
        <div className="pointer-events-none absolute bottom-2 left-1/2 z-30 -translate-x-1/2">
          <span
            className="block rounded-[6px] px-3 py-1 text-[12px] font-extrabold tabular-nums"
            style={{
              background: 'rgba(20,25,35,0.82)',
              backdropFilter: 'blur(10px)',
              color: winColor,
              boxShadow: big ? `0 4px 14px rgba(${winRgb},0.55)` : 'none',
              animation: 'cb-chip-pop-stable 360ms cubic-bezier(0.34,1.56,0.64,1) both',
            }}
          >
            {formatUsd(BigInt(pull.valueCC))}
          </span>
        </div>
      )}

      {/* Local keyframes */}
      <style jsx>{`
        @keyframes cb-reel-glow {
          0% { opacity: 0; transform: scale(0.85); }
          40% { opacity: 1; transform: scale(1.05); }
          100% { opacity: 0.7; transform: scale(1); }
        }
        @keyframes cb-chip-pop-stable {
          0%   { opacity: 0; transform: scale(0.78); }
          60%  { opacity: 1; transform: scale(1.08); }
          100% { opacity: 1; transform: scale(1); }
        }
        @keyframes cb-sparkle {
          0% { opacity: 0; transform: translate(-50%,-50%) rotate(var(--rot,0deg)) translateY(-50px) scale(0.6); }
          25% { opacity: 1; }
          100% { opacity: 0; transform: translate(-50%,-50%) rotate(var(--rot,0deg)) translateY(-110px) scale(1.4); }
        }
      `}</style>
    </div>
  );
}
