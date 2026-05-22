'use client';

const STORAGE_KEY = 'crazycase.roulette.identity.v1';

export interface RouletteIdentity {
  playerId: string;
  username: string;
}

export function getOrCreateRouletteIdentity(): RouletteIdentity {
  if (typeof window === 'undefined') {
    return { playerId: 'anon', username: 'Player' };
  }
  const existing = sessionStorage.getItem(STORAGE_KEY);
  if (existing !== null) {
    try {
      const parsed = JSON.parse(existing) as RouletteIdentity;
      if (typeof parsed.playerId === 'string' && typeof parsed.username === 'string') return parsed;
    } catch {
      // fall through to recreate
    }
  }
  const id = crypto.randomUUID();
  const username = `Player ${id.slice(0, 4).toUpperCase()}`;
  const identity: RouletteIdentity = { playerId: id, username };
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
  return identity;
}
