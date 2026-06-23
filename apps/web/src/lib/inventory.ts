import 'server-only';

import { createHash } from 'node:crypto';

import { getSupabaseAdmin } from './supabase-admin';

// ---------------------------------------------------------------------------
// Shared shapes
// ---------------------------------------------------------------------------

export type InventoryStatus =
  | 'available'
  | 'locked'
  | 'pending_withdraw'
  | 'withdrawn'
  | 'sold'
  | 'lost_in_bet';

export interface InventoryItem {
  id: string;
  skinId: string;
  name: string;
  weapon: string | null;
  finish: string | null;
  category: string;
  rarity: string;
  isStattrak: boolean;
  isSouvenir: boolean;
  valueCc: string;
  imageUrl: string | null;
  iconUrl: string | null;
  status: InventoryStatus;
  acquiredAt: string;
}

// Shape that comes back from the user_inventory + skins JOIN.
interface JoinedRow {
  id: string;
  skin_id: string;
  current_value_cc: number | string;
  status: InventoryStatus;
  acquired_at: string;
  skins: {
    name: string;
    weapon: string | null;
    finish: string | null;
    category: string;
    rarity: string;
    is_stattrak: boolean;
    is_souvenir: boolean;
    image_url: string | null;
    icon_url: string | null;
  } | null;
}

export function mapJoinedRow(row: JoinedRow): InventoryItem {
  const skin = row.skins;
  return {
    id: row.id,
    skinId: row.skin_id,
    name: skin?.name ?? 'Unknown',
    weapon: skin?.weapon ?? null,
    finish: skin?.finish ?? null,
    category: skin?.category ?? 'other',
    rarity: skin?.rarity ?? 'consumer',
    isStattrak: skin?.is_stattrak ?? false,
    isSouvenir: skin?.is_souvenir ?? false,
    valueCc: String(row.current_value_cc),
    imageUrl: skin?.image_url ?? null,
    iconUrl: skin?.icon_url ?? null,
    status: row.status,
    acquiredAt: row.acquired_at,
  };
}

// ---------------------------------------------------------------------------
// Idempotency helpers
// ---------------------------------------------------------------------------

export function hashIds(ids: readonly string[]): string {
  const sorted = [...ids].sort();
  return createHash('sha256').update(sorted.join(',')).digest('hex').slice(0, 24);
}

// ---------------------------------------------------------------------------
// JSON error helper
// ---------------------------------------------------------------------------

export function errorJson(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

// ---------------------------------------------------------------------------
// Internal route guard — settle-win / settle-loss are server-to-server only.
// ---------------------------------------------------------------------------

export function assertInternalToken(request: Request): void {
  const expected = process.env.INTERNAL_API_SECRET;
  if (!expected) {
    throw new Error('INTERNAL_API_SECRET not set');
  }
  const provided = request.headers.get('x-internal-token');
  if (provided !== expected) {
    const err = new Error('forbidden: bad internal token');
    (err as Error & { status?: number }).status = 403;
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Inventory query
// ---------------------------------------------------------------------------

export interface ListInventoryArgs {
  userId: string;
  status: 'available' | 'locked' | 'all';
  limit: number;
  offset: number;
  sort: 'value_desc' | 'value_asc' | 'newest' | 'oldest';
}

export interface InventoryListResult {
  items: InventoryItem[];
  totalValueCc: string;
  totalCount: number;
  available: { count: number; valueCc: string };
  locked: { count: number; valueCc: string };
}

export async function listUserInventory(args: ListInventoryArgs): Promise<InventoryListResult> {
  const supabase = getSupabaseAdmin();

  let query = supabase
    .from('user_inventory')
    .select(
      `id, skin_id, current_value_cc, status, acquired_at,
       skins:skin_id ( name, weapon, finish, category, rarity, is_stattrak, is_souvenir, image_url, icon_url )`,
    )
    .eq('user_id', args.userId);

  if (args.status !== 'all') {
    query = query.eq('status', args.status);
  } else {
    // 'all' still excludes terminal states by default (sold/withdrawn/lost).
    query = query.in('status', ['available', 'locked', 'pending_withdraw']);
  }

  switch (args.sort) {
    case 'value_desc':
      query = query.order('current_value_cc', { ascending: false });
      break;
    case 'value_asc':
      query = query.order('current_value_cc', { ascending: true });
      break;
    case 'oldest':
      query = query.order('acquired_at', { ascending: true });
      break;
    case 'newest':
    default:
      query = query.order('acquired_at', { ascending: false });
      break;
  }

  query = query.range(args.offset, args.offset + args.limit - 1);

  const { data, error } = await query;
  if (error) {
    throw new Error(`listUserInventory: ${error.message}`);
  }

  const rows = (data ?? []) as unknown as JoinedRow[];
  const items = rows.map(mapJoinedRow);

  // Aggregate counts/values across all non-terminal rows (separate small query).
  const { data: agg, error: aggError } = await supabase
    .from('user_inventory')
    .select('status, current_value_cc')
    .eq('user_id', args.userId)
    .in('status', ['available', 'locked', 'pending_withdraw']);

  if (aggError) {
    throw new Error(`listUserInventory.agg: ${aggError.message}`);
  }

  let availCount = 0;
  let availValue = 0n;
  let lockedCount = 0;
  let lockedValue = 0n;
  let totalValue = 0n;
  let totalCount = 0;

  for (const row of agg ?? []) {
    const v = BigInt(String((row as { current_value_cc: number | string }).current_value_cc));
    totalValue += v;
    totalCount += 1;
    const status = (row as { status: InventoryStatus }).status;
    if (status === 'available') {
      availCount += 1;
      availValue += v;
    } else if (status === 'locked') {
      lockedCount += 1;
      lockedValue += v;
    }
  }

  return {
    items,
    totalValueCc: totalValue.toString(),
    totalCount,
    available: { count: availCount, valueCc: availValue.toString() },
    locked: { count: lockedCount, valueCc: lockedValue.toString() },
  };
}
