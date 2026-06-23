'use client';

const STORAGE_KEY = 'crazycase.coinflip.identity.v1';

export interface CoinflipIdentity {
  playerId: string;
  username: string;
}

export function getOrCreateCoinflipIdentity(): CoinflipIdentity {
  if (typeof window === 'undefined') {
    return { playerId: 'anon', username: 'Player' };
  }
  const existing = sessionStorage.getItem(STORAGE_KEY);
  if (existing !== null) {
    try {
      const parsed = JSON.parse(existing) as CoinflipIdentity;
      if (typeof parsed.playerId === 'string' && typeof parsed.username === 'string') return parsed;
    } catch { /* recreate */ }
  }
  const id = crypto.randomUUID();
  const username = `Player ${id.slice(0, 4).toUpperCase()}`;
  const identity: CoinflipIdentity = { playerId: id, username };
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
  return identity;
}
