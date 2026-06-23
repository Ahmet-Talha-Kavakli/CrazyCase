'use client';

const STORAGE_KEY = 'crazycase.contracts.identity.v1';

export interface ContractsIdentity {
  playerId: string;
  username: string;
}

export function getOrCreateContractsIdentity(): ContractsIdentity {
  if (typeof window === 'undefined') {
    return { playerId: 'anon', username: 'Player' };
  }
  const existing = sessionStorage.getItem(STORAGE_KEY);
  if (existing !== null) {
    try {
      const parsed = JSON.parse(existing) as ContractsIdentity;
      if (typeof parsed.playerId === 'string' && typeof parsed.username === 'string') return parsed;
    } catch { /* fall through */ }
  }
  const id = crypto.randomUUID();
  const identity: ContractsIdentity = {
    playerId: id,
    username: `Player ${id.slice(0, 4).toUpperCase()}`,
  };
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
  return identity;
}
