'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { DICE_TARGET_MAX, DICE_TARGET_MIN, type DiceDirection } from '@crazycase/game-dice';

interface Props {
  target: number;
  direction: DiceDirection;
  onChangeTarget: (value: number) => void;
  /** Most recent roll (0-100) — shows a marker that animates into place. */
  lastRoll: number | null;
  /** True while the dice are rolling; suppresses pointer interaction. */
  rolling: boolean;
  /** True when the slider should be locked entirely (no target changes). */
  disabled: boolean;
  /** When the last roll resolved a win/loss — colors the marker. */
  lastWon: boolean | null;
}

/**
 * 0-100 horizontal slider. Two semantic zones (lose / win) painted based on
 * direction. The target handle drags the dividing line, and the most recent
 * roll is shown as a pin marker that animates from the previous value.
 *
 * Implements native HTMLInput[type="range"] semantics for accessibility while
 * the visual track is fully custom.
 */
export function DiceSlider({
  target,
  direction,
  onChangeTarget,
  lastRoll,
  rolling,
  disabled,
  lastWon,
}: Props) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [draggingFromPointer, setDraggingFromPointer] = useState(false);

  // Pointer drag — gives a continuous feeling that the native input can't match
  // on its own (it jumps in discrete steps based on `step`).
  const handlePointer = useCallback(
    (clientX: number) => {
      if (disabled || rolling) return;
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const ratio = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1);
      const raw = DICE_TARGET_MIN + ratio * (DICE_TARGET_MAX - DICE_TARGET_MIN);
      onChangeTarget(Math.round(raw * 100) / 100);
    },
    [disabled, rolling, onChangeTarget],
  );

  useEffect(() => {
    if (!draggingFromPointer) return;
    const onMove = (e: PointerEvent) => handlePointer(e.clientX);
    const onUp = () => setDraggingFromPointer(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [draggingFromPointer, handlePointer]);

  const targetPct = ((target - DICE_TARGET_MIN) / (DICE_TARGET_MAX - DICE_TARGET_MIN)) * 100;
  const rollPct = lastRoll === null ? null : (lastRoll / 100) * 100;

  return (
    <div className="dice-slider">
      <div className="dice-slider__ticks" aria-hidden="true">
        {[0, 25, 50, 75, 100].map((t) => (
          <span key={t} style={{ left: `${t}%` }}>
            {t}
          </span>
        ))}
      </div>
      <div
        ref={trackRef}
        className="dice-slider__track"
        data-direction={direction}
        data-disabled={disabled ? 'true' : 'false'}
        data-tracking={draggingFromPointer ? 'true' : 'false'}
        onPointerDown={(e) => {
          e.preventDefault();
          setDraggingFromPointer(true);
          handlePointer(e.clientX);
        }}
      >
        {/* Lose / win segments — coloured based on direction. */}
        {direction === 'over' ? (
          <>
            <div className="dice-slider__seg dice-slider__seg--lose" style={{ width: `${targetPct}%` }} />
            <div
              className="dice-slider__seg dice-slider__seg--win"
              style={{ left: `${targetPct}%`, right: 0 }}
            />
          </>
        ) : (
          <>
            <div
              className="dice-slider__seg dice-slider__seg--win"
              style={{ width: `${targetPct}%` }}
            />
            <div
              className="dice-slider__seg dice-slider__seg--lose"
              style={{ left: `${targetPct}%`, right: 0 }}
            />
          </>
        )}

        {/* Target handle */}
        <div
          className="dice-slider__handle"
          style={{ left: `${targetPct}%` }}
          role="slider"
          aria-valuemin={DICE_TARGET_MIN}
          aria-valuemax={DICE_TARGET_MAX}
          aria-valuenow={target}
          tabIndex={disabled ? -1 : 0}
        >
          <span className="dice-slider__handle-pill">{target.toFixed(2)}</span>
        </div>

        {/* Most-recent roll marker */}
        {rollPct !== null ? (
          <div
            className="dice-slider__marker"
            data-tone={lastWon === null ? 'neutral' : lastWon ? 'win' : 'loss'}
            data-rolling={rolling ? 'true' : 'false'}
            style={{ left: `${rollPct}%` }}
          >
            <span className="dice-slider__marker-value">{lastRoll!.toFixed(2)}</span>
          </div>
        ) : null}
      </div>

      <input
        type="range"
        min={DICE_TARGET_MIN}
        max={DICE_TARGET_MAX}
        step={0.01}
        value={target}
        onChange={(e) => onChangeTarget(Number(e.target.value))}
        disabled={disabled || rolling}
        className="dice-slider__native"
        aria-label="Hedef"
      />
    </div>
  );
}
