import { NextResponse } from 'next/server';
import { initSession } from '@/lib/skin-bonanza-room';

export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const session = await initSession();
    return NextResponse.json(session);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to init session';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
