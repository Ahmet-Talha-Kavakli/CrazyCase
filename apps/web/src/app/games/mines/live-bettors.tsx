'use client';

import { useEffect, useState } from 'react';
import { formatUsd } from '@/lib/format';

interface LiveDrop {
  id: string;
  username: string;
  outcomeLabel: string;
  multiplier?: number;
  netCC: string;
  payoutCC: string;
  timestamp: number;
}

const POLL_MS = 2_000;

export function MinesLiveBettors() {
  const [drops, setDrops] = useState<LiveDrop[]>([]);

  useEffect(() => {
    let cancelled = false;
    const fetchDrops = async () => {
      try {
        const res = await fetch('/api/live-drops?game=mines&limit=20', { cache: 'no-store' });
        if (!res.ok) return;
        const json = (await res.json()) as { drops?: LiveDrop[] };
        if (!cancelled && Array.isArray(json.drops)) setDrops(json.drops);
      } catch {
        // swallow — endpoint may not exist yet in some envs
      }
    };
    void fetchDrops();
    const handle = window.setInterval(fetchDrops, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(handle);
    };
  }, []);

  if (drops.length === 0) {
    return (
      <div className="mines-live mines-live--empty">
        İlk büyük çekişi bekliyoruz…
      </div>
    );
  }

  return (
    <div className="mines-live">
      <h3 className="mines-live__title">Canlı kazançlar</h3>
      <ul className="mines-live__list">
        {drops.slice(0, 12).map((d) => {
          const net = BigInt(d.netCC);
          const isWin = net > 0n;
          return (
            <li key={d.id} className="mines-live__row" data-tone={isWin ? 'win' : 'loss'}>
              <span className="mines-live__name" title={d.username}>{d.username}</span>
              <span className="mines-live__mult">{d.outcomeLabel}</span>
              <span className="mines-live__net">
                {isWin ? '+' : ''}{formatUsd(net)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
