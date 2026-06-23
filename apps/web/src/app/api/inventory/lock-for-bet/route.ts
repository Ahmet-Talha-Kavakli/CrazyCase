import { NextResponse } from 'next/server';
import { z } from 'zod';

import { getOrCreateCurrentUser } from '@/lib/auth/current-user';
import { errorJson } from '@/lib/inventory';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';

const BodySchema = z.object({
  betId: z.string().uuid(),
  inventoryIds: z.array(z.string().uuid()).min(1).max(200),
});

export async function POST(request: Request) {
  let me;
  try {
    me = await getOrCreateCurrentUser();
  } catch {
    return errorJson('unauthorized', 401);
  }

  const raw = await request.json().catch(() => null);
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return errorJson(parsed.error.issues[0]?.message ?? 'invalid body', 400);
  }
  const { betId, inventoryIds } = parsed.data;

  const supabase = getSupabaseAdmin();

  try {
    // Verify the bet belongs to current user and is in 'placed' status before locking.
    const { data: bet, error: betError } = await supabase
      .from('game_bets')
      .select('id, user_id, status')
      .eq('id', betId)
      .maybeSingle();

    if (betError) return errorJson(`bet lookup failed: ${betError.message}`, 500);
    if (!bet) return errorJson('bet not found', 404);
    if ((bet as { user_id: string }).user_id !== me.id) {
      return errorJson('forbidden: bet does not belong to user', 403);
    }
    if ((bet as { status: string }).status !== 'placed') {
      return errorJson(`bet not lockable (status=${(bet as { status: string }).status})`, 400);
    }

    const { data, error } = await supabase.rpc('lock_skins_for_bet', {
      p_user_id: me.id,
      p_bet_id: betId,
      p_inventory_ids: inventoryIds,
    });

    if (error) {
      // The RPC raises when not all skins are lockable — surface as 409.
      const isPartial = error.message.includes('lock failed');
      return errorJson(error.message, isPartial ? 409 : 500);
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return errorJson('lock_skins_for_bet returned no rows', 500);

    return NextResponse.json({
      totalLockedCc: String((row as { total_locked_cc: number | string }).total_locked_cc),
      lockedCount: Number((row as { locked_count: number }).locked_count),
    });
  } catch (err) {
    return errorJson(err instanceof Error ? err.message : 'internal error', 500);
  }
}
