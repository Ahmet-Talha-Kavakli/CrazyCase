'use client';

import { memo } from 'react';
import Image from 'next/image';
import type { CoinflipSide } from '@crazycase/game-coinflip';

interface Props {
  /** Hangi yüz görünecek: 'T' (turuncu) yoksa 'CT' (mavi). */
  face: CoinflipSide;
  /** Coin'i sürekli flip eder (fight phase). */
  spinning?: boolean;
  /** Boyut (px). Default 220. */
  size?: number;
}

/**
 * 3D coin — iki yüz: T (turuncu) ve CT (mavi). Spinning=true iken sürekli Y
 * ekseninde döner; durduğunda 'face' prop'una göre o yüze yapışır.
 */
function Coin3DImpl({ face, spinning = false, size = 220 }: Props) {
  const targetDeg = face === 'T' ? 0 : 180;
  return (
    <div
      className="coinflip-coin-3d"
      style={{
        width: size,
        height: size,
        perspective: 900,
      }}
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          transformStyle: 'preserve-3d',
          transition: spinning ? 'none' : 'transform 0.7s cubic-bezier(0.34, 1.56, 0.64, 1)',
          transform: spinning ? undefined : `rotateY(${targetDeg}deg)`,
          animation: spinning ? 'coinflip-spin 1.6s linear infinite' : undefined,
          willChange: 'transform',
        }}
      >
        <CoinFace side="T" />
        <CoinFace side="CT" back />
      </div>
      <style>{`
        @keyframes coinflip-spin {
          0%   { transform: rotateY(0deg); }
          100% { transform: rotateY(360deg); }
        }
      `}</style>
    </div>
  );
}

function CoinFace({ side, back }: { side: CoinflipSide; back?: boolean }) {
  const src = side === 'T' ? '/scenes/coinflip-coin-t.png' : '/scenes/coinflip-coin-ct.png';
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        backfaceVisibility: 'hidden',
        transform: back === true ? 'rotateY(180deg)' : undefined,
        display: 'grid',
        placeItems: 'center',
        filter: side === 'T'
          ? 'drop-shadow(0 0 24px rgba(251,146,60,0.35))'
          : 'drop-shadow(0 0 24px rgba(56,189,248,0.35))',
      }}
    >
      <Image
        src={src}
        alt=""
        aria-hidden
        width={440}
        height={440}
        unoptimized
        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
      />
    </div>
  );
}

export const Coin3D = memo(Coin3DImpl);
