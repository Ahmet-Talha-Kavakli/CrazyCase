import { NextResponse } from 'next/server';
import { snapshot } from '@/lib/case-battle-room';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const snap = snapshot();
    return NextResponse.json(snap);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Lobby read failed' },
      { status: 500 },
    );
  }
}
