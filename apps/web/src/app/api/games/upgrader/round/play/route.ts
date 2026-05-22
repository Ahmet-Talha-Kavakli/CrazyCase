import { NextResponse } from 'next/server';
import { playRound, SessionError } from '@/lib/upgrader-session';

export const dynamic = 'force-dynamic';

interface PlayRequestBody {
  sessionId?: unknown;
  sourceSkinId?: unknown;
  sourcePriceCC?: unknown;
  targetSkinId?: unknown;
  targetPriceCC?: unknown;
  clientSeed?: unknown;
}

function parseCC(value: unknown): bigint | null {
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    try {
      return BigInt(value);
    } catch {
      return null;
    }
  }
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
    return BigInt(value);
  }
  return null;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as PlayRequestBody;
  const { sessionId, sourceSkinId, targetSkinId, clientSeed } = body;
  const sourcePriceCC = parseCC(body.sourcePriceCC);
  const targetPriceCC = parseCC(body.targetPriceCC);

  if (
    typeof sessionId !== 'string' ||
    typeof sourceSkinId !== 'string' ||
    typeof targetSkinId !== 'string' ||
    typeof clientSeed !== 'string' ||
    sourcePriceCC === null ||
    targetPriceCC === null
  ) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  try {
    const result = await playRound({
      sessionId,
      sourceSkinId,
      sourcePriceCC,
      targetSkinId,
      targetPriceCC,
      clientSeed,
    });
    return NextResponse.json({
      roundId: result.roundId,
      nonce: result.nonce,
      serverSeedHash: result.serverSeedHash,
      clientSeed: result.clientSeed,
      rngRaw: result.rngRaw,
      rollValue: result.rollValue,
      probability: result.probability,
      multiplier: result.multiplier,
      won: result.won,
      endedAt: result.endedAt,
    });
  } catch (err) {
    if (err instanceof SessionError) {
      const status = err.message.includes('not found') ? 404 : 400;
      return NextResponse.json({ error: err.message }, { status });
    }
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
