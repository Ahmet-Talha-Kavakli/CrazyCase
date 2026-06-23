import 'server-only';
import { caseRoll, type SkinPoolItem } from '@crazycase/game-case-opening';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import { getSupabaseAdmin } from './supabase-admin';

/**
 * Server-side case opening orchestration.
 *
 * Reads catalog from Supabase (cases + case_items + skins), resolves drops via
 * the deterministic mapper from @crazycase/game-case-opening, and persists each
 * drop via the open_case_record_drop RPC (which handles wallet debit + ledger).
 */

export type SkinRarity =
  | 'consumer'
  | 'industrial'
  | 'milspec'
  | 'restricted'
  | 'classified'
  | 'covert'
  | 'contraband'
  | 'extraordinary';

export interface SkinRecord {
  id: string;                 // public.skins.id (uuid)
  externalId: string;         // package/legacy id
  name: string;
  weapon: string | null;
  rarity: SkinRarity;
  priceCC: bigint;
  imageUrl: string | null;
  category: string;
}

export interface CaseItemRecord {
  skinId: string;
  weight: number;
  position: number;
  skin: SkinRecord;
  /** Computed: this slot's probability as a 0..1 number. */
  probability: number;
}

export interface CaseRecord {
  id: string;
  slug: string;
  name: string;
  category: string;
  priceCC: bigint;
  imageUrl: string;
  description: string | null;
  isFeatured: boolean;
  openCount: bigint;
  items: CaseItemRecord[];
  /** Cumulative rarity distribution percentages, derived from items. */
  rarityDistribution: Record<SkinRarity, number>;
  /** Decorative "old" price for SALE chip, when isOnSale=true. Read from metadata. */
  displayOriginalPriceCC: bigint | null;
  isOnSale: boolean;
  /** Hellcase-style layered card color base. When null, falls back to imageUrl alone. */
  colorTheme: string | null;
}

interface CaseRow {
  id: string;
  slug: string;
  name: string;
  category: string;
  price_cc: string;
  image_url: string;
  description: string | null;
  is_featured: boolean;
  open_count: string;
  metadata: Record<string, unknown> | null;
}

interface CaseItemRow {
  skin_id: string;
  weight: string;
  position: number;
  skins: SkinRow;
}

interface SkinRow {
  id: string;
  external_id: string;
  name: string;
  weapon: string | null;
  rarity: SkinRarity;
  price_cc: string;
  image_url: string | null;
  category: string;
}

function mapSkin(row: SkinRow): SkinRecord {
  return {
    id: row.id,
    externalId: row.external_id,
    name: row.name,
    weapon: row.weapon,
    rarity: row.rarity,
    priceCC: BigInt(row.price_cc),
    imageUrl: row.image_url,
    category: row.category,
  };
}

function deriveDistribution(items: { weight: number; skin: { rarity: SkinRarity } }[]): Record<SkinRarity, number> {
  const totals: Record<SkinRarity, number> = {
    consumer: 0, industrial: 0, milspec: 0, restricted: 0,
    classified: 0, covert: 0, contraband: 0, extraordinary: 0,
  };
  let sum = 0;
  for (const it of items) {
    totals[it.skin.rarity] += it.weight;
    sum += it.weight;
  }
  if (sum === 0) return totals;
  for (const k of Object.keys(totals) as SkinRarity[]) totals[k] = totals[k] / sum;
  return totals;
}

function assembleCase(c: CaseRow, items: CaseItemRow[]): CaseRecord {
  const totalWeight = items.reduce((s, it) => s + Number(it.weight), 0);
  const itemRecords: CaseItemRecord[] = items
    .sort((a, b) => a.position - b.position)
    .map((it) => {
      const skin = mapSkin(it.skins);
      const weight = Number(it.weight);
      return {
        skinId: skin.id,
        weight,
        position: it.position,
        skin,
        probability: totalWeight === 0 ? 0 : weight / totalWeight,
      };
    });

  const meta = c.metadata ?? {};
  const rawOrig = (meta as Record<string, unknown>)['displayOriginalPriceCC'];
  const displayOriginal =
    typeof rawOrig === 'string' || typeof rawOrig === 'number'
      ? BigInt(rawOrig)
      : null;
  const isOnSale = (meta as Record<string, unknown>)['isOnSale'] === true;
  const rawColor = (meta as Record<string, unknown>)['colorTheme'];
  const colorTheme = typeof rawColor === 'string' ? rawColor : null;

  return {
    id: c.id,
    slug: c.slug,
    name: c.name,
    category: c.category,
    priceCC: BigInt(c.price_cc),
    imageUrl: c.image_url,
    description: c.description,
    isFeatured: c.is_featured,
    openCount: BigInt(c.open_count),
    items: itemRecords,
    rarityDistribution: deriveDistribution(itemRecords.map((i) => ({ weight: i.weight, skin: { rarity: i.skin.rarity } }))),
    displayOriginalPriceCC: displayOriginal,
    isOnSale,
    colorTheme,
  };
}

// ---------------------------------------------------------------------------
// Catalog reads
// ---------------------------------------------------------------------------

export async function listCases(): Promise<CaseRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data: cases, error } = await supabase
    .from('cases')
    .select('id, slug, name, category, price_cc, image_url, description, is_featured, open_count, metadata')
    .eq('is_active', true)
    .order('is_featured', { ascending: false })
    .order('price_cc', { ascending: true });
  if (error) throw new Error(`listCases: ${error.message}`);

  const ids = (cases ?? []).map((c) => c.id);
  if (ids.length === 0) return [];

  const { data: items, error: itemsErr } = await supabase
    .from('case_items')
    .select('case_id, skin_id, weight, position, skins(id, external_id, name, weapon, rarity, price_cc, image_url, category)')
    .in('case_id', ids);
  if (itemsErr) throw new Error(`listCases items: ${itemsErr.message}`);

  const itemsByCase = new Map<string, CaseItemRow[]>();
  for (const row of items ?? []) {
    const arr = itemsByCase.get(row.case_id as string) ?? [];
    arr.push(row as unknown as CaseItemRow);
    itemsByCase.set(row.case_id as string, arr);
  }

  return (cases ?? []).map((c) =>
    assembleCase(c as CaseRow, itemsByCase.get(c.id) ?? []),
  );
}

export async function getCaseBySlug(slug: string): Promise<CaseRecord | null> {
  const supabase = getSupabaseAdmin();
  const { data: cs, error } = await supabase
    .from('cases')
    .select('id, slug, name, category, price_cc, image_url, description, is_featured, open_count, metadata')
    .eq('slug', slug)
    .eq('is_active', true)
    .maybeSingle();
  if (error) throw new Error(`getCaseBySlug: ${error.message}`);
  if (cs === null) return null;

  const { data: items, error: itemsErr } = await supabase
    .from('case_items')
    .select('skin_id, weight, position, skins(id, external_id, name, weapon, rarity, price_cc, image_url, category)')
    .eq('case_id', cs.id);
  if (itemsErr) throw new Error(`getCaseBySlug items: ${itemsErr.message}`);

  return assembleCase(cs as CaseRow, (items ?? []) as unknown as CaseItemRow[]);
}

// ---------------------------------------------------------------------------
// Open / spin
// ---------------------------------------------------------------------------

export interface DropResult {
  dropId: string;
  caseSlug: string;
  batchId: string;
  batchPosition: number;
  skin: SkinRecord;
  valueCC: bigint;
  status: 'pending' | 'demo';
  /** Provably fair audit trail (revealed immediately for atomic case-opens). */
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  /** Position in the spun reel (0..reelLength-1). */
  reelWinningIndex: number;
  /** Pre-built reel of skins (the same reel the client animates). */
  reel: SkinRecord[];
  isDemo: boolean;
}

const REEL_LENGTH = 60;
// The winning slot is placed near the right end of the reel so the visible
// "near-miss" items are the ones the spin scrolls through in the last seconds.
const REEL_WIN_INDEX = 45;

interface ReelBuildOpts {
  itemsBySkinId: Map<string, CaseItemRecord>;
  winningSkinId: string;
  poolForWeightedPicks: CaseItemRecord[];
  /** Use a stable hash for reel randomness so verification can reproduce it. */
  randHex: string;
}

// Tiny PRNG seeded from hex string — deterministic per drop nonce.
function makeRng(seed: string): () => number {
  // FNV-1a 32-bit hash of the seed string.
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = (h * 0x01000193) >>> 0;
  }
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    h = h >>> 0;
    return h / 0x100000000;
  };
}

/**
 * Build a reel of length REEL_LENGTH with the winning item at REEL_WIN_INDEX,
 * surrounded by 2-3 deliberately high-rarity items (sector standard near-miss
 * design). Other slots are filled by rarity-weighted random picks from the
 * case pool so the reel feels true to the case.
 */
function buildReel({ itemsBySkinId, winningSkinId, poolForWeightedPicks, randHex }: ReelBuildOpts): SkinRecord[] {
  const rng = makeRng(randHex);
  const reel: SkinRecord[] = new Array(REEL_LENGTH);

  const winningItem = itemsBySkinId.get(winningSkinId);
  if (winningItem === undefined) throw new Error('buildReel: missing winning skin');
  reel[REEL_WIN_INDEX] = winningItem.skin;

  // Pick 2-3 high-rarity items to bracket the winning slot.
  const sortedByPrice = [...poolForWeightedPicks].sort((a, b) =>
    a.skin.priceCC > b.skin.priceCC ? -1 : 1,
  );
  const topTier = sortedByPrice.slice(0, Math.min(4, sortedByPrice.length));
  const neighbours = [REEL_WIN_INDEX - 2, REEL_WIN_INDEX - 1, REEL_WIN_INDEX + 1, REEL_WIN_INDEX + 2];
  for (const idx of neighbours) {
    if (idx < 0 || idx >= REEL_LENGTH) continue;
    const pickFrom = topTier.length > 0 ? topTier : poolForWeightedPicks;
    const pick = pickFrom[Math.floor(rng() * pickFrom.length)];
    if (pick !== undefined) reel[idx] = pick.skin;
  }

  // Weighted random for the rest.
  const totalWeight = poolForWeightedPicks.reduce((s, p) => s + p.weight, 0);
  for (let i = 0; i < REEL_LENGTH; i++) {
    if (reel[i] !== undefined) continue;
    let target = rng() * totalWeight;
    for (const p of poolForWeightedPicks) {
      target -= p.weight;
      if (target <= 0) {
        reel[i] = p.skin;
        break;
      }
    }
    if (reel[i] === undefined) {
      reel[i] = poolForWeightedPicks[poolForWeightedPicks.length - 1]!.skin;
    }
  }

  return reel;
}

export interface OpenCaseParams {
  caseSlug: string;
  userId: string | null; // null when demo-only (no wallet)
  count: number;
  clientSeed?: string;
  isDemo: boolean;
}

export async function openCase(params: OpenCaseParams): Promise<{
  drops: DropResult[];
  totalChargedCC: bigint;
}> {
  const { caseSlug, userId, count, isDemo } = params;
  if (count < 1 || count > 5) throw new Error('count must be 1..5');
  const supabase = getSupabaseAdmin();

  const cf = await getCaseBySlug(caseSlug);
  if (cf === null) throw new Error(`case not found: ${caseSlug}`);

  // Map skin_id -> case item (for weight + skin record).
  const itemsBySkinId = new Map<string, CaseItemRecord>();
  for (const it of cf.items) itemsBySkinId.set(it.skinId, it);

  // Pool in package-engine shape (skin.id is the DB uuid here — matches table).
  // DB enum has "extraordinary" which core's SkinRarity doesn't yet — cast to
  // the engine's pool type since the mapper only reads weight + the skin
  // reference (rarity is opaque to it).
  const enginePool = cf.items.map((it) => ({
    weight: it.weight,
    skin: {
      id: it.skinId,
      name: it.skin.name,
      weapon: it.skin.weapon ?? 'Item',
      exterior: 'FT' as const,
      rarity: it.skin.rarity,
      priceCC: it.skin.priceCC,
      imageUrl: it.skin.imageUrl ?? '',
    },
  })) as unknown as SkinPoolItem[];

  const batchId = crypto.randomUUID();
  const baseClientSeed = params.clientSeed ?? `cf-${batchId}`;
  const drops: DropResult[] = [];
  let totalCharged = 0n;

  if (userId === null && !isDemo) {
    throw new Error('userId required for non-demo open');
  }

  // 1) Atomic batch debit (only for real opens). Idempotent on batchId.
  if (!isDemo && userId !== null) {
    const totalCC = cf.priceCC * BigInt(count);
    const { error: debitErr } = await supabase.rpc('case_batch_debit', {
      p_user_id: userId,
      p_total_cc: Number(totalCC),
      p_batch_id: batchId,
    });
    if (debitErr) {
      // Surface a clean error so the API can return 400 to the client.
      if (debitErr.message.includes('insufficient balance')) {
        throw new Error('Bakiye yetersiz');
      }
      throw new Error(`case_batch_debit: ${debitErr.message}`);
    }
    totalCharged = totalCC;
  }

  // 2) Resolve each drop and persist (no per-drop wallet effect).
  for (let i = 0; i < count; i++) {
    const nonce = i + 1;
    const clientSeed = `${baseClientSeed}:${nonce}`;
    const serverSeed = await createServerSeed();
    const serverSeedHash = await hashServerSeed(serverSeed);
    const rngRaw = await computeHMAC(serverSeed, clientSeed, nonce);
    const winning = caseRoll(rngRaw, enginePool);

    const reel = buildReel({
      itemsBySkinId,
      winningSkinId: winning.skin.id,
      poolForWeightedPicks: cf.items,
      randHex: rngRaw,
    });

    const { data: rpcData, error: rpcErr } = await supabase.rpc('case_record_drop', {
      p_user_id: userId ?? '00000000-0000-0000-0000-000000000000',
      p_case_id: cf.id,
      p_skin_id: winning.skin.id,
      p_value_cc: Number(winning.skin.priceCC),
      p_server_seed_hash: serverSeedHash,
      p_server_seed: serverSeed,
      p_client_seed: clientSeed,
      p_nonce: nonce,
      p_rng_raw: rngRaw,
      p_batch_id: batchId,
      p_batch_position: i,
      p_reel_winning_index: REEL_WIN_INDEX,
      p_is_demo: isDemo,
    });
    if (rpcErr) throw new Error(`case_record_drop: ${rpcErr.message}`);
    const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;

    const skinRecord = itemsBySkinId.get(winning.skin.id)!.skin;
    drops.push({
      dropId: row.drop_id as string,
      caseSlug: cf.slug,
      batchId,
      batchPosition: i,
      skin: skinRecord,
      valueCC: skinRecord.priceCC,
      status: isDemo ? 'demo' : 'pending',
      serverSeed,
      serverSeedHash,
      clientSeed,
      nonce,
      rngRaw,
      reelWinningIndex: REEL_WIN_INDEX,
      reel,
      isDemo,
    });
  }

  return { drops, totalChargedCC: totalCharged };
}

// ---------------------------------------------------------------------------
// Settlement
// ---------------------------------------------------------------------------

export async function sellDrop(userId: string, dropId: string): Promise<{ creditedCC: bigint }> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc('sell_case_drop', {
    p_user_id: userId,
    p_drop_id: dropId,
  });
  if (error) throw new Error(`sellDrop: ${error.message}`);
  const row = Array.isArray(data) ? data[0] : data;
  return { creditedCC: BigInt(row.credited_cc as number | string) };
}

export async function keepDrop(userId: string, dropId: string): Promise<{ inventoryId: string }> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc('keep_case_drop', {
    p_user_id: userId,
    p_drop_id: dropId,
  });
  if (error) throw new Error(`keepDrop: ${error.message}`);
  const row = Array.isArray(data) ? data[0] : data;
  return { inventoryId: row.inventory_id as string };
}

// ---------------------------------------------------------------------------
// Verify (single drop lookup for /verify/[dropId])
// ---------------------------------------------------------------------------

export interface VerifyDropRecord {
  dropId: string;
  caseSlug: string;
  caseName: string;
  skinId: string;
  skinName: string;
  skinImageUrl: string | null;
  skinRarity: SkinRarity;
  valueCC: bigint;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  createdAt: string;
  isDemo: boolean;
}

export async function getDropForVerify(dropId: string): Promise<VerifyDropRecord | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('case_drops')
    .select(
      'id, case_id, skin_id, value_cc, server_seed, server_seed_hash, client_seed, nonce, rng_raw, created_at, is_demo, cases(slug, name), skins(name, image_url, rarity)',
    )
    .eq('id', dropId)
    .maybeSingle();
  if (error) throw new Error(`getDropForVerify: ${error.message}`);
  if (data === null) return null;
  const row = data as unknown as {
    id: string; case_id: string; skin_id: string; value_cc: string;
    server_seed: string; server_seed_hash: string; client_seed: string;
    nonce: string; rng_raw: string; created_at: string; is_demo: boolean;
    cases: { slug: string; name: string };
    skins: { name: string; image_url: string | null; rarity: SkinRarity };
  };
  return {
    dropId: row.id,
    caseSlug: row.cases.slug,
    caseName: row.cases.name,
    skinId: row.skin_id,
    skinName: row.skins.name,
    skinImageUrl: row.skins.image_url,
    skinRarity: row.skins.rarity,
    valueCC: BigInt(row.value_cc),
    serverSeed: row.server_seed,
    serverSeedHash: row.server_seed_hash,
    clientSeed: row.client_seed,
    nonce: Number(row.nonce),
    rngRaw: row.rng_raw,
    createdAt: row.created_at,
    isDemo: row.is_demo,
  };
}

// ---------------------------------------------------------------------------
// Recent global drops (for live ticker)
// ---------------------------------------------------------------------------

export interface RecentDropTickerItem {
  dropId: string;
  username: string;
  caseSlug: string;
  caseName: string;
  skinName: string;
  skinImageUrl: string | null;
  skinRarity: SkinRarity;
  valueCC: string;
  createdAt: string;
}

export async function listRecentDrops(limit = 30): Promise<RecentDropTickerItem[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('case_drops')
    .select(
      'id, value_cc, created_at, is_demo, users(username), cases(slug, name), skins(name, image_url, rarity)',
    )
    .eq('is_demo', false)
    .not('user_id', 'is', null)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(`listRecentDrops: ${error.message}`);
  return (data ?? []).map((r) => {
    const row = r as unknown as {
      id: string; value_cc: string; created_at: string; is_demo: boolean;
      users: { username: string };
      cases: { slug: string; name: string };
      skins: { name: string; image_url: string | null; rarity: SkinRarity };
    };
    return {
      dropId: row.id,
      username: row.users.username,
      caseSlug: row.cases.slug,
      caseName: row.cases.name,
      skinName: row.skins.name,
      skinImageUrl: row.skins.image_url,
      skinRarity: row.skins.rarity,
      valueCC: row.value_cc,
      createdAt: row.created_at,
    };
  });
}
