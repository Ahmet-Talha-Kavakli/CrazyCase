import { NextResponse } from 'next/server';
import { z } from 'zod';

import { getOrCreateCurrentUser } from '@/lib/auth/current-user';
import { errorJson } from '@/lib/inventory';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { createWalletService } from '@crazycase/wallet';

export const dynamic = 'force-dynamic';

const MAX_QTY = 10;

const BodySchema = z.object({
  skinId: z.string().uuid(),
  quantity: z.coerce.number().int().min(1).max(MAX_QTY),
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
    const issue = parsed.error.issues[0];
    if (issue?.code === 'too_big') {
      return errorJson(`quantity exceeds limit of ${MAX_QTY}`, 400);
    }
    return errorJson(issue?.message ?? 'invalid body', 400);
  }
  const { skinId, quantity } = parsed.data;

  const supabase = getSupabaseAdmin();

  try {
    // Look up skin price + active flag.
    const { data: skin, error: skinError } = await supabase
      .from('skins')
      .select('id, price_cc, is_active, is_tradable')
      .eq('id', skinId)
      .maybeSingle();

    if (skinError) return errorJson(`skin lookup failed: ${skinError.message}`, 500);
    if (!skin) return errorJson('skin not found', 404);
    if (!(skin as { is_active: boolean }).is_active) {
      return errorJson('skin is not available for purchase', 400);
    }

    const unitPrice = BigInt(String((skin as { price_cc: number | string }).price_cc));
    const totalCost = unitPrice * BigInt(quantity);

    const wallet = createWalletService(supabase);
    const balance = await wallet.getBalance(me.id);
    if (balance.balanceCc < totalCost) {
      return errorJson('insufficient balance', 400);
    }

    // Debit wallet first (atomic via wallet_apply).
    const debit = await wallet.apply({
      userId: me.id,
      kind: 'skin_buy',
      deltaCc: -totalCost,
      refTable: 'skins',
      refId: skinId,
      metadata: { skinId, quantity, unitPriceCc: unitPrice.toString() },
    });

    // Insert N inventory rows.
    const rowsToInsert = Array.from({ length: quantity }, () => ({
      user_id: me.id,
      skin_id: skinId,
      acquired_price_cc: unitPrice.toString(),
      current_value_cc: unitPrice.toString(),
      source: 'shop_buy',
      status: 'available',
    }));

    const { data: inserted, error: insertError } = await supabase
      .from('user_inventory')
      .insert(rowsToInsert)
      .select('id, skin_id');

    if (insertError || !inserted) {
      // Compensating credit so we don't strand the user's CC.
      await wallet.apply({
        userId: me.id,
        kind: 'adjustment',
        deltaCc: totalCost,
        refTable: 'skins',
        refId: skinId,
        metadata: { reason: 'buy_rollback', error: insertError?.message ?? 'unknown' },
      });
      return errorJson(`inventory insert failed: ${insertError?.message ?? 'no rows'}`, 500);
    }

    return NextResponse.json({
      purchased: inserted.map((row) => ({
        inventoryId: (row as { id: string }).id,
        skinId: (row as { skin_id: string }).skin_id,
      })),
      newBalance: debit.balanceAfter.toString(),
    });
  } catch (err) {
    return errorJson(err instanceof Error ? err.message : 'internal error', 500);
  }
}
