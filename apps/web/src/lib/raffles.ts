import 'server-only';
import { getSupabaseAdmin } from './supabase-admin';

export type RaffleKind = 'daily_drop' | 'jackpot_rookie' | 'jackpot_pro' | 'jackpot_legend';
export type RaffleStatus = 'active' | 'drawing' | 'settled' | 'cancelled';
export type RafflePrizeKind = 'skin' | 'cc';

export interface Raffle {
  id: string;
  kind: RaffleKind;
  status: RaffleStatus;
  title: string;
  subtitle: string | null;
  prizeKind: RafflePrizeKind;
  prizeValueCC: number;
  prizeSkinName: string | null;
  prizeImageUrl: string | null;
  ticketPriceCC: number | null;
  maxTicketsPerUser: number | null;
  serverSeedHash: string;
  opensAt: string;
  drawsAt: string;
  totalTickets: number;
  totalParticipants: number;
}

export interface RaffleEntry {
  raffleId: string;
  ticketCount: number;
  ccSpent: number;
}

export interface RaffleWinner {
  id: string;
  raffleId: string;
  raffleKind: RaffleKind;
  raffleTitle: string;
  username: string;
  avatarUrl: string | null;
  prizeKind: RafflePrizeKind;
  prizeValueCC: number;
  prizeSkinName: string | null;
  prizeImageUrl: string | null;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  winningTicketIdx: number;
  totalTickets: number;
  createdAt: string;
}

interface RaffleRow {
  id: string;
  kind: RaffleKind;
  status: RaffleStatus;
  title: string;
  subtitle: string | null;
  prize_kind: RafflePrizeKind;
  prize_value_cc: number;
  prize_skin_name: string | null;
  prize_image_url: string | null;
  ticket_price_cc: number | null;
  max_tickets_per_user: number | null;
  server_seed_hash: string;
  opens_at: string;
  draws_at: string;
  total_tickets: number;
  total_participants: number;
}

function rowToRaffle(r: RaffleRow): Raffle {
  return {
    id: r.id,
    kind: r.kind,
    status: r.status,
    title: r.title,
    subtitle: r.subtitle,
    prizeKind: r.prize_kind,
    prizeValueCC: Number(r.prize_value_cc),
    prizeSkinName: r.prize_skin_name,
    prizeImageUrl: r.prize_image_url,
    ticketPriceCC: r.ticket_price_cc !== null ? Number(r.ticket_price_cc) : null,
    maxTicketsPerUser: r.max_tickets_per_user,
    serverSeedHash: r.server_seed_hash,
    opensAt: r.opens_at,
    drawsAt: r.draws_at,
    totalTickets: Number(r.total_tickets),
    totalParticipants: Number(r.total_participants),
  };
}

export async function listActiveRaffles(): Promise<Raffle[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('raffles')
    .select('id, kind, status, title, subtitle, prize_kind, prize_value_cc, prize_skin_name, prize_image_url, ticket_price_cc, max_tickets_per_user, server_seed_hash, opens_at, draws_at, total_tickets, total_participants')
    .eq('status', 'active')
    .order('kind', { ascending: true });
  if (error) throw new Error(`listActiveRaffles: ${error.message}`);
  return (data ?? []).map((r) => rowToRaffle(r as RaffleRow));
}

export async function getUserEntries(userId: string, raffleIds: string[]): Promise<Map<string, RaffleEntry>> {
  if (raffleIds.length === 0) return new Map();
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('raffle_entries')
    .select('raffle_id, ticket_count, cc_spent')
    .eq('user_id', userId)
    .in('raffle_id', raffleIds);
  if (error) throw new Error(`getUserEntries: ${error.message}`);
  const map = new Map<string, RaffleEntry>();
  for (const row of data ?? []) {
    map.set(row.raffle_id as string, {
      raffleId: row.raffle_id as string,
      ticketCount: Number(row.ticket_count),
      ccSpent: Number(row.cc_spent),
    });
  }
  return map;
}

export interface DailyClaimStatus {
  canClaim: boolean;
  currentStreak: number;
  longestStreak: number;
  nextClaimAt: string | null;
}

export async function getDailyClaimStatus(userId: string): Promise<DailyClaimStatus> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('raffle_daily_claims')
    .select('last_claim_at, current_streak, longest_streak')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error(`getDailyClaimStatus: ${error.message}`);

  if (!data) {
    return { canClaim: true, currentStreak: 0, longestStreak: 0, nextClaimAt: null };
  }

  const lastClaim = new Date(data.last_claim_at as string);
  const nextClaim = new Date(lastClaim.getTime() + 24 * 60 * 60 * 1000);
  return {
    canClaim: nextClaim.getTime() <= Date.now(),
    currentStreak: data.current_streak as number,
    longestStreak: data.longest_streak as number,
    nextClaimAt: nextClaim.toISOString(),
  };
}

export async function listRecentWinners(limit = 20): Promise<RaffleWinner[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('raffle_winners')
    .select(`
      id, raffle_id, user_username, user_avatar_url,
      prize_kind, prize_value_cc, prize_skin_name, prize_image_url,
      server_seed, server_seed_hash, client_seed,
      winning_ticket_idx, total_tickets, created_at,
      raffles!inner(kind, title)
    `)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(`listRecentWinners: ${error.message}`);

  return (data ?? []).map((row: Record<string, unknown>) => {
    const raffle = row.raffles as { kind: RaffleKind; title: string } | null;
    return {
      id: row.id as string,
      raffleId: row.raffle_id as string,
      raffleKind: (raffle?.kind ?? 'daily_drop') as RaffleKind,
      raffleTitle: raffle?.title ?? 'Raffle',
      username: row.user_username as string,
      avatarUrl: row.user_avatar_url as string | null,
      prizeKind: row.prize_kind as RafflePrizeKind,
      prizeValueCC: Number(row.prize_value_cc),
      prizeSkinName: row.prize_skin_name as string | null,
      prizeImageUrl: row.prize_image_url as string | null,
      serverSeed: row.server_seed as string,
      serverSeedHash: row.server_seed_hash as string,
      clientSeed: row.client_seed as string,
      winningTicketIdx: Number(row.winning_ticket_idx),
      totalTickets: Number(row.total_tickets),
      createdAt: row.created_at as string,
    };
  });
}

export async function enterRaffle(args: {
  raffleId: string;
  userId: string;
  tickets: number;
  idempotencyKey?: string;
}): Promise<{ ticketCount: number; totalTickets: number; ccSpent: number; wasReplay: boolean }> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc('raffle_enter', {
    p_raffle_id: args.raffleId,
    p_user_id: args.userId,
    p_tickets: args.tickets,
    p_idempotency_key: args.idempotencyKey ?? null,
  });
  if (error) throw new Error(`enterRaffle: ${error.message}`);
  const row = (Array.isArray(data) ? data[0] : data) as {
    ticket_count: number;
    total_tickets: number;
    cc_spent: number;
    was_replay: boolean;
  };
  return {
    ticketCount: Number(row.ticket_count),
    totalTickets: Number(row.total_tickets),
    ccSpent: Number(row.cc_spent),
    wasReplay: row.was_replay,
  };
}

export async function dailyClaim(args: {
  userId: string;
  raffleId: string;
}): Promise<{
  currentStreak: number;
  longestStreak: number;
  nextClaimAt: string;
  wasClaimed: boolean;
}> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc('raffle_daily_claim', {
    p_user_id: args.userId,
    p_raffle_id: args.raffleId,
  });
  if (error) throw new Error(`dailyClaim: ${error.message}`);
  const row = (Array.isArray(data) ? data[0] : data) as {
    current_streak: number;
    longest_streak: number;
    next_claim_at: string;
    was_claimed: boolean;
  };
  return {
    currentStreak: row.current_streak,
    longestStreak: row.longest_streak,
    nextClaimAt: row.next_claim_at,
    wasClaimed: row.was_claimed,
  };
}

/**
 * Wager-based ticket grant. Called from game settlement routes after a bet
 * settles. Awards 1 ticket per 1000 CC wagered to all active jackpot tiers
 * the user is eligible for (i.e. ticket_price_cc <= 1000 always; bigger
 * tiers still require explicit CC purchase).
 *
 * Policy: every 1000 CC of wager grants 1 ticket in the Rookie jackpot only.
 * Pro / Legend remain CC-purchase only — keeps the prize-to-entry ratio sane.
 */
export async function awardWagerTickets(args: {
  userId: string;
  wagerCC: number;
  refTable: string;
  refId: string;
}): Promise<{ ticketsAwarded: number; raffleId: string | null }> {
  const tickets = Math.floor(args.wagerCC / 1000);
  if (tickets <= 0) return { ticketsAwarded: 0, raffleId: null };

  const supabase = getSupabaseAdmin();
  const { data: raffle, error: selectError } = await supabase
    .from('raffles')
    .select('id')
    .eq('kind', 'jackpot_rookie')
    .eq('status', 'active')
    .maybeSingle();
  if (selectError) throw new Error(`awardWagerTickets select: ${selectError.message}`);
  if (!raffle) return { ticketsAwarded: 0, raffleId: null };

  const idempotencyKey = `wager:${args.refTable}:${args.refId}`;
  // Use raw RPC but with a special path: wager tickets are free (cost = 0).
  // We can't reuse raffle_enter because that charges CC for jackpot tiers.
  // Instead: bump the entries table directly + raffles counters, scoped to
  // wager_ticket_grant which is service-role only.
  const { error: rpcError } = await supabase.rpc('raffle_grant_wager_tickets', {
    p_raffle_id: raffle.id,
    p_user_id: args.userId,
    p_tickets: tickets,
    p_idempotency_key: idempotencyKey,
  });
  if (rpcError) throw new Error(`awardWagerTickets rpc: ${rpcError.message}`);

  return { ticketsAwarded: tickets, raffleId: raffle.id as string };
}
