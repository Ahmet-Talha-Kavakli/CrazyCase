'use client';

import { memo, useEffect, useRef, useState } from 'react';
import { DiceFaceSvg } from './dice-face-svg';

interface Props {
  /** 1..6 — durduğunda gösterilecek yüz. */
  face: number;
  /** True iken hızla rastgele yüzler arasında geçer. */
  rolling: boolean;
  /** px. Default 240. */
  size?: number;
}

/**
 * Dice render. Stake/Roobet stili: roll sırasında face'ler hızla yanıp söner
 * (slot-machine flip), durduğunda sonuç face'ine smooth scale-bounce snap.
 * Pseudo-3D: derin shadow + hafif perspective tilt animasyonu.
 */
function Dice3DImpl({ face, rolling, size = 240 }: Props) {
  // Roll sırasında her ~80ms'de rastgele bir yüz göster.
  const [shownFace, setShownFace] = useState<number>(face);

  useEffect(() => {
    if (!rolling) {
      setShownFace(face);
      return;
    }
    let cancelled = false;
    const tick = () => {
      if (cancelled) return;
      setShownFace(1 + Math.floor(Math.random() * 6));
      window.setTimeout(tick, 75);
    };
    tick();
    return () => { cancelled = true; };
  }, [rolling, face]);

  return (
    <div
      className="dice-cube"
      data-rolling={rolling}
      style={{
        position: 'relative',
        width: size,
        height: size,
      }}
    >
      <div
        className="dice-cube__face"
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: 20,
          overflow: 'hidden',
          boxShadow:
            '0 24px 48px -16px rgba(0,0,0,0.9), ' +
            '0 8px 16px -8px rgba(0,0,0,0.6)',
        }}
      >
        <DiceFaceSvg value={shownFace} bg="obsidian" />
      </div>
      <style>{`
        .dice-cube {
          transform-origin: center center;
        }
        .dice-cube[data-rolling='true'] {
          animation: dice-cube-rolling 0.6s linear infinite;
        }
        .dice-cube[data-rolling='false'] {
          animation: dice-cube-settle 0.7s cubic-bezier(0.22, 1.4, 0.36, 1) both;
        }
        @keyframes dice-cube-rolling {
          0%   { transform: rotate(0deg)   scale(1)     translateY(0); }
          25%  { transform: rotate(90deg)  scale(0.94)  translateY(-12px); }
          50%  { transform: rotate(180deg) scale(1.02)  translateY(0); }
          75%  { transform: rotate(270deg) scale(0.94)  translateY(-12px); }
          100% { transform: rotate(360deg) scale(1)     translateY(0); }
        }
        @keyframes dice-cube-settle {
          0%   { transform: scale(1.18) rotate(-6deg); }
          50%  { transform: scale(0.96) rotate(2deg); }
          100% { transform: scale(1)    rotate(0deg); }
        }
      `}</style>
    </div>
  );
}

export const Dice3D = memo(Dice3DImpl);

/** Sayı slot-flip animation: from -> to'ya hızla saya saya iner. */
export function DiceNumberFlip({ value }: { value: number | null }) {
  const [display, setDisplay] = useState<number | null>(value);
  const tickRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (tickRef.current !== null) {
      clearTimeout(tickRef.current);
      tickRef.current = null;
    }
    if (value === null) { setDisplay(null); return; }
    let i = 0;
    let cancelled = false;
    const tick = () => {
      if (cancelled) return;
      i++;
      if (i < 12) {
        setDisplay(1 + Math.floor(Math.random() * 6));
        tickRef.current = setTimeout(tick, 50 + i * 10);
      } else {
        setDisplay(value);
      }
    };
    tick();
    return () => {
      cancelled = true;
      if (tickRef.current !== null) clearTimeout(tickRef.current);
    };
  }, [value]);

  return <span className="tabular-nums">{display ?? '—'}</span>;
}
