'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@crazycase/ui/lib/cn';

export type DialPhase = 'idle' | 'spinning' | 'landed-win' | 'landed-loss';

interface Props {
  /** Success probability in [0, 1]. Drives the size of the green arc. */
  probability: number;
  /** Current phase. `landed-*` triggers the win/loss flash. */
  phase: DialPhase;
  /**
   * Uniform PF roll in [0, 1) that determines the landing position. The needle
   * lands at `rollValue * 360°` (mod 360). When `rollValue < probability` the
   * needle stops inside the green arc → win flash.
   */
  rollValue: number | null;
  /** Duration in ms for the full spin animation. Default 3000. */
  spinDurationMs?: number;
  /** Called when the spin animation completes (just before flash). */
  onSpinEnd?: () => void;
}

/**
 * Radial upgrader dial — CSGOEmpire / Hellcase style.
 *
 *   * A circular track is split into a green "success" arc (sized = probability)
 *     and a red "fail" arc (the rest). The success arc starts at the top
 *     (12 o'clock) and grows clockwise.
 *   * A needle spins clockwise for ~spinDurationMs, doing several full rotations
 *     then easing onto the deterministic landing angle = `rollValue × 360°`.
 *   * Landing angle is computed once when (phase, rollValue) flip from idle to
 *     spinning. The same value drives the win/loss outcome on the server, so
 *     the visual is deterministic from PF — no client-side fudging.
 */
export function UpgradeDial({
  probability,
  phase,
  rollValue,
  spinDurationMs = 3000,
  onSpinEnd,
}: Props) {
  const clampedProb = Math.max(0, Math.min(1, probability));
  const arcLengthDeg = clampedProb * 360;

  // The needle starts at -90° (12 o'clock) and rotates clockwise. We track its
  // last "rest" rotation so subsequent spins can build on it (no jump-back).
  const [rotationDeg, setRotationDeg] = useState(-90);
  const startedRoll = useRef<number | null>(null);
  const endTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (phase === 'spinning' && rollValue !== null && startedRoll.current !== rollValue) {
      startedRoll.current = rollValue;
      // Land at: top of dial (-90°) plus `rollValue × 360°` clockwise.
      // Add a chunk of extra turns so it visibly spins. Use modular distance
      // from current rotation to make every spin smooth & forward-only.
      const targetWithin = -90 + rollValue * 360;
      const extraTurns = 5; // five full revolutions then settle
      const current = rotationDeg;
      // Find the smallest forward delta to a coterminal target angle, then add turns.
      const normalisedTargetMod = ((targetWithin % 360) + 360) % 360;
      const currentMod = ((current % 360) + 360) % 360;
      let forwardDelta = normalisedTargetMod - currentMod;
      if (forwardDelta <= 0) forwardDelta += 360;
      const finalRotation = current + extraTurns * 360 + forwardDelta;
      setRotationDeg(finalRotation);

      if (endTimer.current !== null) clearTimeout(endTimer.current);
      endTimer.current = setTimeout(() => {
        onSpinEnd?.();
      }, spinDurationMs);
    }

    if (phase === 'idle') {
      startedRoll.current = null;
    }

    return () => {
      if (endTimer.current !== null && phase !== 'spinning') {
        clearTimeout(endTimer.current);
        endTimer.current = null;
      }
    };
  }, [phase, rollValue, spinDurationMs, onSpinEnd, rotationDeg]);

  const trackBackground = useMemo(() => {
    // SVG-style conic gradient starting at 12 o'clock (top). conic-gradient
    // default starts at the top edge — perfect alignment with our needle.
    if (arcLengthDeg <= 0) return 'conic-gradient(#ef4444 0deg, #ef4444 360deg)';
    if (arcLengthDeg >= 360) return 'conic-gradient(#22c55e 0deg, #22c55e 360deg)';
    return `conic-gradient(#22c55e 0deg ${arcLengthDeg}deg, #ef4444 ${arcLengthDeg}deg 360deg)`;
  }, [arcLengthDeg]);

  const flash =
    phase === 'landed-win'
      ? 'shadow-[0_0_120px_24px_rgba(34,197,94,0.55)]'
      : phase === 'landed-loss'
        ? 'shadow-[0_0_120px_24px_rgba(239,68,68,0.45)]'
        : 'shadow-[0_0_60px_8px_rgba(0,0,0,0.45)]';

  return (
    <div
      className={cn(
        'relative mx-auto aspect-square w-full max-w-[340px] rounded-full transition-shadow duration-300',
        flash,
      )}
      role="img"
      aria-label={`Yükseltme şansı %${(clampedProb * 100).toFixed(1)}`}
    >
      {/* Outer track — colored arcs */}
      <div
        className="absolute inset-0 rounded-full"
        style={{ background: trackBackground }}
      />

      {/* Tick marks every 10% — subtle visual reference */}
      <Ticks />

      {/* Inner cutout — gives the colored ring its thickness */}
      <div className="absolute inset-[14%] rounded-full bg-[color:var(--color-surface-primary)]" />

      {/* Centre disc with the probability readout */}
      <div className="absolute inset-[18%] flex flex-col items-center justify-center rounded-full bg-[color:var(--color-surface-secondary)] shadow-inner">
        <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[color:var(--color-label-tertiary)]">
          Şans
        </div>
        <div
          className="font-bold leading-none tabular-nums text-[color:var(--color-label-primary)]"
          style={{ fontSize: 'clamp(28px, 6vw, 44px)' }}
        >
          {(clampedProb * 100).toFixed(1)}
          <span className="ml-0.5 text-[16px] font-medium text-[color:var(--color-label-tertiary)]">
            %
          </span>
        </div>
        {phase === 'landed-win' && (
          <div className="mt-1 text-[12px] font-semibold uppercase tracking-wider text-[color:var(--color-system-green)]">
            Kazandın
          </div>
        )}
        {phase === 'landed-loss' && (
          <div className="mt-1 text-[12px] font-semibold uppercase tracking-wider text-[color:var(--color-system-red)]">
            Kaybettin
          </div>
        )}
        {phase === 'spinning' && (
          <div className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
            Çevriliyor…
          </div>
        )}
      </div>

      {/* Needle — anchored at centre, rotates with cubic easing */}
      <div
        className="pointer-events-none absolute inset-0 origin-center"
        style={{
          transform: `rotate(${rotationDeg}deg)`,
          transition:
            phase === 'spinning'
              ? `transform ${spinDurationMs}ms cubic-bezier(0.12, 0.74, 0.2, 1)`
              : 'none',
        }}
      >
        <div className="absolute left-1/2 top-1/2 h-[3px] w-[46%] -translate-y-1/2 origin-left">
          <div
            className="h-full rounded-full"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.5) 25%, #fff 90%, rgba(255,255,255,1) 100%)',
            }}
          />
          {/* Arrowhead */}
          <div
            className="absolute right-[-6px] top-1/2 h-3 w-3 -translate-y-1/2 rotate-45"
            style={{ background: '#fff', boxShadow: '0 0 8px rgba(255,255,255,0.8)' }}
          />
        </div>
      </div>

      {/* Centre hub */}
      <div
        aria-hidden
        className="absolute left-1/2 top-1/2 z-10 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          background: '#fff',
          boxShadow:
            '0 0 0 4px var(--color-surface-secondary), 0 0 0 5px rgba(255,255,255,0.4)',
        }}
      />
    </div>
  );
}

function Ticks() {
  // 36 ticks (every 10°), each a slim radial line near the outer edge.
  // Each tick is a thin vertical bar positioned at dial centre, then rotated
  // around centre and pushed outward via translateY in the rotated frame.
  return (
    <div className="pointer-events-none absolute inset-0">
      {Array.from({ length: 36 }, (_, i) => (
        <div
          key={i}
          className="absolute left-1/2 top-1/2 h-2 w-[2px]"
          style={{
            transform: `translate(-50%, -50%) rotate(${i * 10}deg) translateY(-46%)`,
            background:
              i % 9 === 0 ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.18)',
          }}
        />
      ))}
    </div>
  );
}
