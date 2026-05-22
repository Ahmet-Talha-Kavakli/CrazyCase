'use client';

import {
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { cn } from '@crazycase/ui/lib/cn';
import {
  DICE_MAX_TARGET,
  DICE_MIN_TARGET,
  DICE_RANGE,
  diceMultiplier,
  diceProbability,
  floorMultiplier,
  roundTarget,
  type DiceDirection,
} from '@crazycase/game-dice';

/**
 * DiceSlider — THE centerpiece. A horizontal 0–100 track with a draggable target
 * marker. Direction toggle (Under | Over). The "winning zone" is highlighted in
 * green; the losing zone in red. Roll results land as a pin on the track with a
 * tail/glow that decays over a couple seconds.
 *
 * Interaction:
 *   - Drag the thumb to move the target (clamped to [2, 98]).
 *   - Click anywhere on the track to set the target.
 *   - Keyboard: ←/→ steps by 0.1, Shift+arrow by 1.0, Home/End jumps to bounds.
 *
 * The component is purely presentational — state is owned by the parent room.
 */

interface RollPin {
  /** Roll value in [0, 100). */
  roll: number;
  /** Whether the roll won (affects color). */
  won: boolean;
  /** Timestamp so we can animate the tail decay. */
  bornAt: number;
  /** Stable key — round id from the parent. */
  key: string;
}

interface Props {
  target: number;
  direction: DiceDirection;
  onTargetChange: (value: number) => void;
  onDirectionChange: (d: DiceDirection) => void;
  /** Most recent roll pin to display on the track. null clears the pin. */
  pin: RollPin | null;
  /** When true (rolling phase), the slider is locked. */
  locked: boolean;
}

export function DiceSlider({
  target,
  direction,
  onTargetChange,
  onDirectionChange,
  pin,
  locked,
}: Props) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const labelId = useId();

  const winLow = direction === 'under' ? 0 : target;
  const winHigh = direction === 'under' ? target : DICE_RANGE;
  const winLowPct = (winLow / DICE_RANGE) * 100;
  const winHighPct = (winHigh / DICE_RANGE) * 100;

  const probability = diceProbability(target, direction);
  const probabilityPct = probability * 100;
  const multiplier = floorMultiplier(diceMultiplier(target, direction));
  const targetPct = (target / DICE_RANGE) * 100;

  // ── Pointer-to-target conversion ───────────────────────────────────────────
  const setFromClientX = useCallback(
    (clientX: number) => {
      const track = trackRef.current;
      if (track === null) return;
      const rect = track.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const raw = ratio * DICE_RANGE;
      const clamped = Math.min(DICE_MAX_TARGET, Math.max(DICE_MIN_TARGET, raw));
      onTargetChange(roundTarget(clamped));
    },
    [onTargetChange],
  );

  // ── Drag handling (pointer events for unified mouse + touch) ──────────────
  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (locked) return;
      (e.target as Element).setPointerCapture?.(e.pointerId);
      setDragging(true);
      setFromClientX(e.clientX);
    },
    [locked, setFromClientX],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragging || locked) return;
      setFromClientX(e.clientX);
    },
    [dragging, locked, setFromClientX],
  );

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    (e.target as Element).releasePointerCapture?.(e.pointerId);
    setDragging(false);
  }, []);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (locked) return;
      const step = e.shiftKey ? 1.0 : 0.1;
      let next = target;
      if (e.key === 'ArrowLeft') next = target - step;
      else if (e.key === 'ArrowRight') next = target + step;
      else if (e.key === 'Home') next = DICE_MIN_TARGET;
      else if (e.key === 'End') next = DICE_MAX_TARGET;
      else return;
      e.preventDefault();
      onTargetChange(
        roundTarget(Math.min(DICE_MAX_TARGET, Math.max(DICE_MIN_TARGET, next))),
      );
    },
    [target, locked, onTargetChange],
  );

  // ── Pin lifecycle / tail glow ──────────────────────────────────────────────
  const [pinAge, setPinAge] = useState(0);
  useLayoutEffect(() => {
    if (pin === null) {
      setPinAge(0);
      return;
    }
    let raf = 0;
    const tick = () => {
      const age = (Date.now() - pin.bornAt) / 1000;
      setPinAge(age);
      if (age < 3) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [pin]);

  // 0 → 1 attack/decay envelope — short ramp-in then slow fade.
  const pinTailOpacity = useMemo(() => {
    if (pin === null) return 0;
    if (pinAge < 0.15) return pinAge / 0.15; // attack
    return Math.max(0, 1 - (pinAge - 0.15) / 2.5); // decay over 2.5s
  }, [pin, pinAge]);

  const winColor = 'var(--color-system-green)';
  const loseColor = 'var(--color-system-red)';

  return (
    <div className="space-y-4">
      <DirectionToggle direction={direction} onChange={onDirectionChange} locked={locked} />

      <div
        className="relative select-none touch-none"
        role="slider"
        tabIndex={0}
        aria-labelledby={labelId}
        aria-valuemin={DICE_MIN_TARGET}
        aria-valuemax={DICE_MAX_TARGET}
        aria-valuenow={target}
        aria-disabled={locked}
        onKeyDown={onKeyDown}
      >
        {/* Tick row */}
        <div className="mb-2 flex justify-between px-1 text-[10px] font-medium tabular-nums text-[color:var(--color-label-tertiary)]">
          {[0, 25, 50, 75, 100].map((t) => (
            <span key={t}>{t}</span>
          ))}
        </div>

        {/* The track — clickable + draggable region */}
        <div
          ref={trackRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className={cn(
            'relative h-12 cursor-pointer rounded-full border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] transition-shadow',
            dragging && 'shadow-[0_0_0_4px_rgba(255,255,255,0.06)]',
            locked && 'cursor-not-allowed opacity-80',
          )}
        >
          {/* Lose region (full track, red wash) */}
          <div
            className="absolute inset-y-0 left-0 w-full rounded-full"
            style={{
              background: `linear-gradient(180deg, ${loseColor}26, ${loseColor}10)`,
            }}
          />

          {/* Win region */}
          <div
            className="absolute inset-y-0 rounded-full"
            style={{
              left: `${winLowPct}%`,
              width: `${Math.max(0.001, winHighPct - winLowPct)}%`,
              background: `linear-gradient(180deg, ${winColor}55, ${winColor}22)`,
              boxShadow: `inset 0 0 0 1px ${winColor}55, 0 0 24px ${winColor}55`,
            }}
          />

          {/* Center grid lines for orientation */}
          {[25, 50, 75].map((t) => (
            <div
              key={t}
              className="pointer-events-none absolute top-1/2 -translate-y-1/2"
              style={{ left: `${t}%` }}
            >
              <div className="h-3 w-px bg-[color:var(--color-label-tertiary)] opacity-30" />
            </div>
          ))}

          {/* Roll pin (rendered behind the thumb for clarity but glows over) */}
          {pin !== null && (
            <div
              className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
              style={{
                left: `${Math.min(99.5, Math.max(0.5, (pin.roll / DICE_RANGE) * 100))}%`,
              }}
              aria-hidden
            >
              {/* Glow halo */}
              <div
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{
                  width: 56,
                  height: 56,
                  background: `radial-gradient(circle, ${pin.won ? winColor : loseColor}55 0%, ${pin.won ? winColor : loseColor}00 70%)`,
                  opacity: pinTailOpacity,
                }}
              />
              {/* Tail (small comet-streak going toward the target) */}
              <div
                className="absolute left-1/2 top-1/2 h-[3px] -translate-y-1/2 rounded-full"
                style={{
                  width: 60,
                  transform: 'translate(-50%, -50%)',
                  background: `linear-gradient(90deg, ${pin.won ? winColor : loseColor}00, ${pin.won ? winColor : loseColor}cc 60%, ${pin.won ? winColor : loseColor}00)`,
                  opacity: pinTailOpacity * 0.85,
                }}
              />
              {/* Pin head */}
              <div
                className="relative h-5 w-5 rounded-full border-2 border-white"
                style={{
                  background: pin.won ? winColor : loseColor,
                  boxShadow: `0 0 16px ${pin.won ? winColor : loseColor}cc`,
                }}
              />
              {/* Pin value pill */}
              <div
                className="absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-[--radius-sm] px-1.5 py-0.5 text-[10px] font-bold tabular-nums"
                style={{
                  background: pin.won ? `${winColor}` : `${loseColor}`,
                  color: '#fff',
                  opacity: Math.min(1, pinTailOpacity + 0.35),
                }}
              >
                {pin.roll.toFixed(2)}
              </div>
            </div>
          )}

          {/* Target thumb */}
          <div
            className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${targetPct}%` }}
          >
            <div
              className={cn(
                'flex h-10 w-7 items-center justify-center rounded-md border-2 border-[color:var(--color-label-primary)] bg-[color:var(--color-surface-primary)] shadow-lg transition-transform',
                dragging && 'scale-110',
              )}
              style={{ boxShadow: `0 4px 14px rgba(0,0,0,0.35), 0 0 0 1px ${winColor}55` }}
            >
              <div className="flex flex-col gap-0.5">
                <div className="h-3 w-px bg-[color:var(--color-label-secondary)]" />
                <div className="h-3 w-px bg-[color:var(--color-label-secondary)]" />
              </div>
            </div>
          </div>
        </div>

        {/* Track-end labels */}
        <div className="mt-1.5 flex justify-between text-[10px] font-medium uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
          <span style={{ color: direction === 'under' ? winColor : loseColor }}>
            {direction === 'under' ? 'KAZANIR' : 'KAYBEDER'}
          </span>
          <span id={labelId} className="tabular-nums text-[color:var(--color-label-secondary)]">
            Hedef
          </span>
          <span style={{ color: direction === 'over' ? winColor : loseColor }}>
            {direction === 'over' ? 'KAZANIR' : 'KAYBEDER'}
          </span>
        </div>
      </div>

      <ReadoutRow target={target} multiplier={multiplier} probabilityPct={probabilityPct} />
    </div>
  );
}

function DirectionToggle({
  direction,
  onChange,
  locked,
}: {
  direction: DiceDirection;
  onChange: (d: DiceDirection) => void;
  locked: boolean;
}) {
  return (
    <div className="inline-flex rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] p-1">
      {(['under', 'over'] as const).map((d) => {
        const active = direction === d;
        return (
          <button
            key={d}
            type="button"
            onClick={() => onChange(d)}
            disabled={locked}
            aria-pressed={active}
            className={cn(
              'rounded-[--radius-sm] px-4 py-1.5 text-[12px] font-semibold uppercase tracking-wider transition',
              active
                ? 'bg-[color:var(--color-surface-primary)] text-[color:var(--color-label-primary)] shadow'
                : 'text-[color:var(--color-label-tertiary)] hover:text-[color:var(--color-label-secondary)]',
              locked && 'opacity-40',
            )}
          >
            Roll {d === 'under' ? 'Under' : 'Over'}
          </button>
        );
      })}
    </div>
  );
}

function ReadoutRow({
  target,
  multiplier,
  probabilityPct,
}: {
  target: number;
  multiplier: number;
  probabilityPct: number;
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      <Stat label="Hedef" value={`${target.toFixed(2)}`} suffix="" highlight />
      <Stat
        label="Çarpan"
        value={multiplier.toFixed(2)}
        suffix="×"
        accent="var(--color-accent)"
      />
      <Stat
        label="Kazanma şansı"
        value={probabilityPct.toFixed(2)}
        suffix="%"
        accent="var(--color-system-green)"
      />
    </div>
  );
}

function Stat({
  label,
  value,
  suffix,
  accent,
  highlight,
}: {
  label: string;
  value: string;
  suffix: string;
  accent?: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={cn(
        'rounded-[--radius-md] border border-[color:var(--color-separator)] px-3 py-2.5 text-center',
        highlight === true
          ? 'bg-[color:var(--color-surface-primary)]'
          : 'bg-[color:var(--color-surface-tertiary)]',
      )}
    >
      <div className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {label}
      </div>
      <div
        className="mt-0.5 text-[20px] font-bold tabular-nums"
        style={{ color: accent ?? 'var(--color-label-primary)' }}
      >
        {value}
        <span className="ml-0.5 text-[14px] opacity-80">{suffix}</span>
      </div>
    </div>
  );
}

export type { RollPin };
