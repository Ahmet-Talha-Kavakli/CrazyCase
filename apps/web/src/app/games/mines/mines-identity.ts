'use client';

/** Per-tab identity used as fallback when no Clerk session exists. */
const STORAGE_KEY = 'crazycase.mines.identity.v1';

export interface MinesIdentity {
  playerId: string;
  username: string;
}

export function getOrCreateMinesIdentity(): MinesIdentity {
  if (typeof window === 'undefined') {
    return { playerId: 'anon', username: 'Player' };
  }
  const existing = sessionStorage.getItem(STORAGE_KEY);
  if (existing !== null) {
    try {
      const parsed = JSON.parse(existing) as MinesIdentity;
      if (typeof parsed.playerId === 'string' && typeof parsed.username === 'string') {
        return parsed;
      }
    } catch {
      // fall through
    }
  }
  const id = crypto.randomUUID();
  const username = `Player ${id.slice(0, 4).toUpperCase()}`;
  const identity: MinesIdentity = { playerId: id, username };
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
  return identity;
}
