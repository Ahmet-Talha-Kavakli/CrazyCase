import { NextResponse } from 'next/server';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { dailyClaim } from '@/lib/raffles';

export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const user = await getOrCreateCurrentUser();
    const supabase = getSupabaseAdmin();

    // find the active daily_drop raffle
    const { data: raffle, error: selectError } = await supabase
      .from('raffles')
      .select('id')
      .eq('kind', 'daily_drop')
      .eq('status', 'active')
      .maybeSingle();

    if (selectError) {
      return NextResponse.json({ error: selectError.message }, { status: 500 });
    }
    if (!raffle) {
      return NextResponse.json({ error: 'No active daily drop raffle' }, { status: 404 });
    }

    const result = await dailyClaim({ userId: user.id, raffleId: raffle.id as string });

    return NextResponse.json({
      ok: true,
      raffleId: raffle.id,
      ...result,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown';
    if (msg.includes('no Clerk session')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
