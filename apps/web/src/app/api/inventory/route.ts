import { NextResponse } from 'next/server';
import { z } from 'zod';

import { getOrCreateCurrentUser } from '@/lib/auth/current-user';
import { errorJson, listUserInventory } from '@/lib/inventory';

export const dynamic = 'force-dynamic';

const QuerySchema = z.object({
  status: z.enum(['available', 'locked', 'all']).default('available'),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
  sort: z.enum(['value_desc', 'value_asc', 'newest', 'oldest']).default('newest'),
});

export async function GET(request: Request) {
  let me;
  try {
    me = await getOrCreateCurrentUser();
  } catch {
    return errorJson('unauthorized', 401);
  }

  const url = new URL(request.url);
  const parsed = QuerySchema.safeParse({
    status: url.searchParams.get('status') ?? undefined,
    limit: url.searchParams.get('limit') ?? undefined,
    offset: url.searchParams.get('offset') ?? undefined,
    sort: url.searchParams.get('sort') ?? undefined,
  });

  if (!parsed.success) {
    return errorJson(parsed.error.issues[0]?.message ?? 'invalid query', 400);
  }

  try {
    const result = await listUserInventory({
      userId: me.id,
      ...parsed.data,
    });
    return NextResponse.json(result);
  } catch (err) {
    return errorJson(err instanceof Error ? err.message : 'internal error', 500);
  }
}
