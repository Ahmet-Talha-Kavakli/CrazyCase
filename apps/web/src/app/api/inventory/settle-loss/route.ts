// =============================================================================
// INTERNAL / SERVER-ONLY ROUTE.
//   Settles a losing skin-mode bet via `settle_skin_bet_loss` RPC.
//   Locked skins flip to `lost_in_bet` and migrate to `house_stock`.
//
//   Auth: `x-internal-token` header == `process.env.INTERNAL_API_SECRET`.
// =============================================================================

import { NextResponse } from 'next/server';
import { z } from 'zod';

import { assertInternalToken, errorJson } from '@/lib/inventory';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';

const BodySchema = z.object({
  betId: z.string().uuid(),
});

export async function POST(request: Request) {
  try {
    assertInternalToken(request);
  } catch (err) {
    const status = (err as Error & { status?: number }).status ?? 403;
    return errorJson(err instanceof Error ? err.message : 'forbidden', status);
  }

  const raw = await request.json().catch(() => null);
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return errorJson(parsed.error.issues[0]?.message ?? 'invalid body', 400);
  }
  const { betId } = parsed.data;

  const supabase = getSupabaseAdmin();

  try {
    const { data, error } = await supabase.rpc('settle_skin_bet_loss', {
      p_bet_id: betId,
    });

    if (error) return errorJson(`settle_skin_bet_loss failed: ${error.message}`, 500);

    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return errorJson('settle_skin_bet_loss returned no rows', 500);

    return NextResponse.json({
      skinsLost: Number((row as { skins_lost: number }).skins_lost),
      totalValueCc: String((row as { total_value_cc: number | string }).total_value_cc),
    });
  } catch (err) {
    return errorJson(err instanceof Error ? err.message : 'internal error', 500);
  }
}
