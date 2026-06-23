'use client';

export interface HistoryStripItem {
  roundId: string;
  roundNumber: number;
  multiplier: number;
}

interface Props {
  rounds: HistoryStripItem[];
}

/**
 * Aviator-style horizontal strip of last-round crash points.
 *
 *   < 2×   → red "loss" chip
 *   ≥ 2×   → green "win" chip
 *   ≥ 10×  → solid red "big" chip (Aviator highlight for explosive rounds)
 */
function bucket(m: number): 'win' | 'loss' | 'big' {
  if (m >= 10) return 'big';
  if (m >= 2) return 'win';
  return 'loss';
}

const CHIP_STYLE: Record<'win' | 'loss' | 'big', { background: string; color: string; border: string }> = {
  win: {
    background: 'rgba(16,185,129,0.14)',
    color: '#34d399',
    border: '1px solid rgba(16,185,129,0.32)',
  },
  loss: {
    background: 'rgba(244,63,94,0.12)',
    color: '#f87171',
    border: '1px solid rgba(244,63,94,0.28)',
  },
  big: {
    background: 'rgba(244,63,94,0.85)',
    color: '#fff5f5',
    border: '1px solid rgba(244,63,94,0.95)',
  },
};

export function HistoryStrip({ rounds }: Props) {
  return (
    <div
      className="flex items-center gap-1 overflow-x-auto px-[18px] py-3"
      style={{
        background: '#13161c',
        borderBottom: '1px solid rgba(255,255,255,0.06)',
        scrollbarWidth: 'none',
        fontFamily: 'var(--font-outfit)',
      }}
    >
      {rounds.slice(0, 24).map((r) => {
        const b = bucket(r.multiplier);
        const s = CHIP_STYLE[b];
        return (
          <span
            key={r.roundId}
            className="shrink-0 rounded-[6px] px-[11px] py-[5px] text-[11px] font-extrabold tabular-nums"
            style={{
              background: s.background,
              color: s.color,
              border: s.border,
              letterSpacing: '-0.02em',
            }}
            title={`Round #${r.roundNumber}`}
          >
            {r.multiplier.toFixed(2)}x
          </span>
        );
      })}
      {rounds.length === 0 && (
        <span className="text-[11px] font-bold uppercase" style={{ color: 'rgba(255,255,255,0.36)', letterSpacing: '0.14em' }}>
          Yeni round bekleniyor
        </span>
      )}
    </div>
  );
}
