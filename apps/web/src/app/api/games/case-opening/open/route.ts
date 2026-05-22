import { NextResponse } from 'next/server';
import {
  CaseOpeningEngine,
  InMemoryCaseRegistry,
  SEED_CASES,
  SEED_CASES_BY_ID,
} from '@crazycase/game-case-opening';
import { getSession, nextNonce } from '@/lib/case-opening-session';

export const dynamic = 'force-dynamic';

const registry = new InMemoryCaseRegistry(SEED_CASES);
const engine = new CaseOpeningEngine(registry);

interface OpenRequestBody {
  sessionId?: unknown;
  caseId?: unknown;
  clientSeed?: unknown;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as OpenRequestBody;
  const { sessionId, caseId, clientSeed } = body;

  if (typeof sessionId !== 'string' || typeof caseId !== 'string' || typeof clientSeed !== 'string') {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const session = getSession(sessionId);
  if (!session) {
    return NextResponse.json({ error: 'Session not found or expired' }, { status: 404 });
  }

  const caseConfig = SEED_CASES_BY_ID[caseId];
  if (!caseConfig) {
    return NextResponse.json({ error: `Unknown case: ${caseId}` }, { status: 400 });
  }

  const playerId = 'free-play-user';
  const nonce = nextNonce(sessionId);

  const outcome = await engine.computeOutcome({
    roundId: `${sessionId}-${nonce}`,
    gameType: 'case-opening',
    players: [{ id: playerId, username: 'Player' }],
    bets: { [playerId]: caseConfig.priceCC },
    seeds: {
      serverSeed: session.serverSeed,
      serverSeedHash: session.serverSeedHash,
      clientSeed,
      nonce,
    },
    input: { caseId },
    startedAt: Date.now(),
  });

  return NextResponse.json({
    roundId: outcome.roundId,
    wonSkin: {
      ...outcome.result.wonSkin,
      priceCC: outcome.result.wonSkin.priceCC.toString(),
    },
    rarity: outcome.result.rarity,
    proof: {
      serverSeedHash: session.serverSeedHash,
      clientSeed,
      nonce,
      rngRaw: outcome.rngRaw,
    },
    endedAt: outcome.endedAt,
  });
}
