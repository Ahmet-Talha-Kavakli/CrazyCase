import 'server-only';
import { createServerSeed, hashServerSeed } from '@crazycase/provably-fair';

/**
 * In-memory PF session store. One process = one Map. Survives until restart.
 *
 * Production path: this lives inside a Cloudflare Durable Object keyed by user.
 * For V1 free-play we keep it on the Vercel server side; same shape, simpler host.
 */
interface Session {
  sessionId: string;
  serverSeed: string;
  serverSeedHash: string;
  nonce: number;
  createdAt: number;
}

const SESSIONS = new Map<string, Session>();
const SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour idle = drop

function uuid(): string {
  return crypto.randomUUID();
}

function gc(): void {
  const cutoff = Date.now() - SESSION_TTL_MS;
  for (const [id, s] of SESSIONS) {
    if (s.createdAt < cutoff) SESSIONS.delete(id);
  }
}

export async function initSession(): Promise<{ sessionId: string; serverSeedHash: string }> {
  gc();
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  const sessionId = uuid();
  SESSIONS.set(sessionId, {
    sessionId,
    serverSeed,
    serverSeedHash,
    nonce: 0,
    createdAt: Date.now(),
  });
  return { sessionId, serverSeedHash };
}

export function getSession(sessionId: string): Session | undefined {
  return SESSIONS.get(sessionId);
}

export function nextNonce(sessionId: string): number {
  const session = SESSIONS.get(sessionId);
  if (!session) {
    throw new Error('Session not found');
  }
  session.nonce += 1;
  return session.nonce;
}
