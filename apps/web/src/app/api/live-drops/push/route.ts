import { NextResponse } from 'next/server';
import { pushLiveDrop, type LiveDropGame } from '@/lib/live-drops';

export const dynamic = 'force-dynamic';

const ALLOWED_GAMES: LiveDropGame[] = [
  'case-opening',
  'crash',
  'roulette',
  'mines',
  'coinflip',
  'plinko',
  'dice',
  'tower',
  'wheel',
];

interface Body {
  playerId?: unknown;
  username?: unknown;
  gameType?: unknown;
  outcomeLabel?: unknown;
  multiplier?: unknown;
  netCC?: unknown;
  payoutCC?: unknown;
  rarity?: unknown;
  skinImageUrl?: unknown;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Body;
  const playerId = typeof body.playerId === 'string' ? body.playerId : null;
  const username = typeof body.username === 'string' ? body.username : null;
  const gameType =
    typeof body.gameType === 'string' && ALLOWED_GAMES.includes(body.gameType as LiveDropGame)
      ? (body.gameType as LiveDropGame)
      : null;
  const outcomeLabel = typeof body.outcomeLabel === 'string' ? body.outcomeLabel : null;
  const netCC = typeof body.netCC === 'string' ? body.netCC : null;
  const payoutCC = typeof body.payoutCC === 'string' ? body.payoutCC : null;

  if (playerId === null || username === null || gameType === null || outcomeLabel === null || netCC === null || payoutCC === null) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
  }

  const drop = pushLiveDrop({
    playerId,
    username,
    gameType,
    outcomeLabel,
    multiplier:
      typeof body.multiplier === 'number' && Number.isFinite(body.multiplier) ? body.multiplier : undefined,
    netCC,
    payoutCC,
    rarity: typeof body.rarity === 'string' ? body.rarity : undefined,
    skinImageUrl: typeof body.skinImageUrl === 'string' ? body.skinImageUrl : undefined,
  });
  return NextResponse.json({ drop });
}
