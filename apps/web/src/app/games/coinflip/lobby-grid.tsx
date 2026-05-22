'use client';

import type { CoinflipSerialised } from '@/lib/coinflip-lobby';
import { CoinflipCard } from './coinflip-card';

export type LobbyTab = 'open' | 'fighting' | 'settled';

interface Props {
  tab: LobbyTab;
  open: CoinflipSerialised[];
  active: CoinflipSerialised[];
  recent: CoinflipSerialised[];
  myPlayerId: string | null;
  busyId: string | null;
  onJoin: (cf: CoinflipSerialised) => void;
  onOpenDetail: (cf: CoinflipSerialised) => void;
}

export function LobbyGrid({ tab, open, active, recent, myPlayerId, busyId, onJoin, onOpenDetail }: Props) {
  const items = tab === 'open' ? open : tab === 'fighting' ? active : recent;

  if (items.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center rounded-[--radius-md] border border-dashed border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] px-4 text-center text-[12px] text-[color:var(--color-label-secondary)]">
        {tab === 'open' && 'Şu anda açık coinflip yok — yenisini sen oluştur.'}
        {tab === 'fighting' && 'Aktif çekiliş yok.'}
        {tab === 'settled' && 'Henüz biten coinflip yok.'}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((cf) => (
        <CoinflipCard
          key={cf.id}
          cf={cf}
          myPlayerId={myPlayerId}
          busyId={busyId}
          onJoin={onJoin}
          onOpenDetail={onOpenDetail}
        />
      ))}
    </div>
  );
}
