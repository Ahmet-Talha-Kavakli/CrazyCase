import { NextResponse } from 'next/server';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await getOrCreateCurrentUser();
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('wallets')
      .select('balance_cc, locked_cc, lifetime_wager, lifetime_profit')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({
      balanceCC: (data?.balance_cc ?? 0).toString(),
      lockedCC: (data?.locked_cc ?? 0).toString(),
      lifetimeWager: (data?.lifetime_wager ?? 0).toString(),
      lifetimeProfit: (data?.lifetime_profit ?? 0).toString(),
    });
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
}
