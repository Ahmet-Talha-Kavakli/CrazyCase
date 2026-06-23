import { NextResponse } from 'next/server';
import { z } from 'zod';

import { getOrCreateCurrentUser } from '@/lib/auth/current-user';
import { errorJson, hashIds } from '@/lib/inventory';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { createWalletService } from '@crazycase/wallet';

export const dynamic = 'force-dynamic';

const BodySchema = z.object({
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
  const { inventoryIds } = parsed.data;

  const supabase = getSupabaseAdmin();

  try {
    // Verify ownership + availability + sum value, then mark sold in one update.
    const { data: rows, error: selectError } = await supabase
      .from('user_inventory')
      .select('id, user_id, status, current_value_cc')
      .in('id', inventoryIds);

    if (selectError) {
      return errorJson(`select failed: ${selectError.message}`, 500);
    }

    if (!rows || rows.length !== inventoryIds.length) {
      return errorJson('one or more inventory ids not found', 400);
    }

    let total = 0n;
    for (const row of rows) {
      if ((row as { user_id: string }).user_id !== me.id) {
        return errorJson('forbidden: inventory not owned by user', 403);
      }
      if ((row as { status: string }).status !== 'available') {
        return errorJson('one or more skins are not sellable (status != available)', 400);
      }
      total += BigInt(String((row as { current_value_cc: number | string }).current_value_cc));
    }

    // Mark sold (only those still available — defends against TOCTOU; we re-check below).
    const { data: updated, error: updateError } = await supabase
      .from('user_inventory')
      .update({ status: 'sold', consumed_at: new Date().toISOString() })
      .in('id', inventoryIds)
      .eq('user_id', me.id)
      .eq('status', 'available')
      .select('id');

    if (updateError) {
      return errorJson(`update failed: ${updateError.message}`, 500);
    }

    if (!updated || updated.length !== inventoryIds.length) {
      return errorJson('failed to mark all skins sold (concurrent state change)', 409);
    }

    // Credit wallet via idempotent ledger entry.
    const wallet = createWalletService(supabase);
    const idem = `sell:${me.id}:${hashIds(inventoryIds)}`;

    const result = await wallet.apply({
      userId: me.id,
      kind: 'skin_sell',
      deltaCc: total,
      refTable: 'user_inventory',
      refId: inventoryIds[0],
      idempotencyKey: idem,
      metadata: { inventoryIds, count: inventoryIds.length },
    });

    return NextResponse.json({
      soldCount: inventoryIds.length,
      creditedCc: total.toString(),
      newBalance: result.balanceAfter.toString(),
    });
  } catch (err) {
    return errorJson(err instanceof Error ? err.message : 'internal error', 500);
  }
}
