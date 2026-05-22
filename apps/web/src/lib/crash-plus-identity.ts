'use client';

const STORAGE_KEY = 'crazycase.crash-plus.identity.v1';

export interface CrashPlusIdentity {
  playerId: string;
  username: string;
}

export function getOrCreateCrashPlusIdentity(): CrashPlusIdentity {
  if (typeof window === 'undefined') {
    return { playerId: 'anon', username: 'Player' };
  }
  const existing = sessionStorage.getItem(STORAGE_KEY);
  if (existing !== null) {
    try {
      const parsed = JSON.parse(existing) as CrashPlusIdentity;
      if (typeof parsed.playerId === 'string' && typeof parsed.username === 'string') return parsed;
    } catch {
      // fall through to recreate
    }
  }
  const id = crypto.randomUUID();
  const username = `Player ${id.slice(0, 4).toUpperCase()}`;
  const identity: CrashPlusIdentity = { playerId: id, username };
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
  return identity;
}
