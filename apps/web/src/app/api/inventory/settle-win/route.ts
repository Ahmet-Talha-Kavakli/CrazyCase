// =============================================================================
// INTERNAL / SERVER-ONLY ROUTE.
//   This endpoint settles a winning skin-mode bet by calling the
//   `settle_skin_bet_win` Postgres RPC. It is NOT intended to be called from
//   the browser — game settlement code (Durable Object / server worker)
//   invokes it after a round resolves.
//
//   Auth: shared-secret header `x-internal-token` matching
//   `process.env.INTERNAL_API_SECRET`.
// =============================================================================

import { NextResponse } from 'next/server';
import { z } from 'zod';

import { assertInternalToken, errorJson } from '@/lib/inventory';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';

const BodySchema = z.object({
  betId: z.string().uuid(),
  userId: z.string().uuid(),
  // bigints arrive as strings.
  payoutCc: z.union([z.string(), z.number()]).transform((v) => BigInt(v)),
  multiplier: z.coerce.number().positive(),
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
  const { betId, userId, payoutCc, multiplier } = parsed.data;

  const supabase = getSupabaseAdmin();

  try {
    const { data, error } = await supabase.rpc('settle_skin_bet_win', {
      p_bet_id: betId,
      p_user_id: userId,
      p_payout_cc: payoutCc.toString(),
      p_multiplier: multiplier,
    });

    if (error) return errorJson(`settle_skin_bet_win failed: ${error.message}`, 500);

    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return errorJson('settle_skin_bet_win returned no rows', 500);

    return NextResponse.json({
      skinsReturned: Number((row as { skins_returned: number }).skins_returned),
      skinsAwarded: Number((row as { skins_awarded: number }).skins_awarded),
      ccResidual: String((row as { cc_residual: number | string }).cc_residual),
      awardedSkinIds: ((row as { awarded_skin_ids: string[] | null }).awarded_skin_ids ?? []),
    });
  } catch (err) {
    return errorJson(err instanceof Error ? err.message : 'internal error', 500);
  }
}
