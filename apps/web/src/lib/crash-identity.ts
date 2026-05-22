'use client';

const STORAGE_KEY = 'crazycase.crash.identity.v1';

export interface CrashIdentity {
  playerId: string;
  username: string;
}

export function getOrCreateCrashIdentity(): CrashIdentity {
  if (typeof window === 'undefined') {
    return { playerId: 'anon', username: 'Player' };
  }
  const existing = sessionStorage.getItem(STORAGE_KEY);
  if (existing !== null) {
    try {
      const parsed = JSON.parse(existing) as CrashIdentity;
      if (typeof parsed.playerId === 'string' && typeof parsed.username === 'string') return parsed;
    } catch {
      // fall through to recreate
    }
  }
  const id = crypto.randomUUID();
  const username = `Player ${id.slice(0, 4).toUpperCase()}`;
  const identity: CrashIdentity = { playerId: id, username };
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
  return identity;
}
