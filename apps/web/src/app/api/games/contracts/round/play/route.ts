import { NextResponse } from 'next/server';
import type { SkinRarity } from '@crazycase/core';
import { playRound, SessionError } from '@/lib/contracts-session';

export const dynamic = 'force-dynamic';

const RARITIES: readonly SkinRarity[] = [
  'consumer',
  'industrial',
  'milspec',
  'restricted',
  'classified',
  'covert',
  'contraband',
];

interface PlayRequestBody {
  sessionId?: unknown;
  sourceSkinIds?: unknown;
  sourceRarity?: unknown;
}

function isSkinRarity(value: unknown): value is SkinRarity {
  return typeof value === 'string' && (RARITIES as readonly string[]).includes(value);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as PlayRequestBody;
  const { sessionId, sourceSkinIds, sourceRarity } = body;

  if (typeof sessionId !== 'string') {
    return NextResponse.json({ error: 'Invalid sessionId' }, { status: 400 });
  }
  if (!Array.isArray(sourceSkinIds) || !sourceSkinIds.every((s) => typeof s === 'string')) {
    return NextResponse.json(
      { error: 'sourceSkinIds must be an array of strings' },
      { status: 400 },
    );
  }
  if (!isSkinRarity(sourceRarity)) {
    return NextResponse.json({ error: 'Invalid sourceRarity' }, { status: 400 });
  }

  try {
    const result = await playRound(sessionId, {
      sourceSkinIds: sourceSkinIds as string[],
      sourceRarity,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof SessionError) {
      const status = err.message.includes('not found') ? 404 : 400;
      return NextResponse.json({ error: err.message }, { status });
    }
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
