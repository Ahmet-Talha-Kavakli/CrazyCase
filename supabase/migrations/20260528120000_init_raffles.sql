-- ============================================================================
-- CrazyCase Raffles
--   - raffles: one row per active/historical raffle (daily, jackpot tiers, etc.)
--   - raffle_entries: per-user tickets held for a given raffle (counts, not rows-per-ticket)
--   - raffle_winners: settled outcomes (one row per draw)
--   - raffle_daily_claims: tracks 24h cooldown + streak per user
--
-- Design notes:
--   * Daily Drop is a single perpetual "raffle" row whose draw_at rolls forward
--     every 24h; the same row's entries are wiped at each cycle.
--   * Jackpot tiers (Rookie/Pro/Legend) get a new raffle row every week.
--     A scheduled job creates next week's row right after the current draw.
--   * Tickets are stored as a count (BIGINT) per (user, raffle) — cheap & easy
--     to weight by sum(ticket_count) during the draw.
-- ============================================================================

create type public.raffle_kind as enum (
  'daily_drop',
  'jackpot_rookie',
  'jackpot_pro',
  'jackpot_legend'
);

create type public.raffle_status as enum (
  'active',     -- accepting entries
  'drawing',    -- closed, draw RPC running
  'settled',    -- winner picked + payout done
  'cancelled'
);

create type public.raffle_prize_kind as enum (
  'skin',       -- pays a CS2 skin to inventory
  'cc'          -- pays CC to wallet
);

-- ---------------------------------------------------------------------------
-- RAFFLES
-- ---------------------------------------------------------------------------
create table if not exists public.raffles (
  id                  uuid primary key default gen_random_uuid(),
  kind                public.raffle_kind not null,
  status              public.raffle_status not null default 'active',
  title               text not null,                 -- e.g. "Weekly Legend Jackpot"
  subtitle            text,                          -- short marketing line
  -- prize details (snapshot at creation; if skin is awarded, real inventory row
  -- is created at draw time)
  prize_kind          public.raffle_prize_kind not null,
  prize_value_cc      bigint not null check (prize_value_cc >= 0),
  prize_skin_name     text,                          -- e.g. "AK-47 | Asiimov (Field-Tested)"
  prize_image_url     text,                          -- Steam CDN URL or hosted render
  -- entry pricing & limits (jackpot only; null for daily_drop which is free)
  ticket_price_cc     bigint check (ticket_price_cc is null or ticket_price_cc > 0),
  max_tickets_per_user int check (max_tickets_per_user is null or max_tickets_per_user > 0),
  -- provably fair commitment, revealed at draw
  server_seed_hash    text not null,
  server_seed         text,                          -- revealed after draw
  client_seed         text,                          -- e.g. concatenated entry ids hash
  -- timing
  opens_at            timestamptz not null default now(),
  draws_at            timestamptz not null,          -- when the draw will run
  drawn_at            timestamptz,
  -- denormalised counters (kept up to date by the entry RPC; cheap to read)
  total_tickets       bigint not null default 0,
  total_participants  bigint not null default 0,
  -- bookkeeping
  metadata            jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists raffles_kind_status_idx on public.raffles (kind, status);
create index if not exists raffles_status_draws_idx on public.raffles (status, draws_at) where status = 'active';

-- Only one ACTIVE raffle per kind at a time (enforces the "Daily Drop is one
-- perpetual row" + "one weekly raffle per tier" invariants).
create unique index if not exists raffles_one_active_per_kind
  on public.raffles (kind)
  where status = 'active';

-- ---------------------------------------------------------------------------
-- RAFFLE ENTRIES
--   One row per (user, raffle). ticket_count is an aggregate — wager-based
--   entries increment it; jackpot CC purchases increment it; daily_drop
--   claim sets it to 1.
-- ---------------------------------------------------------------------------
create table if not exists public.raffle_entries (
  raffle_id       uuid not null references public.raffles(id) on delete cascade,
  user_id         uuid not null references public.users(id) on delete cascade,
  ticket_count    bigint not null default 0 check (ticket_count >= 0),
  cc_spent        bigint not null default 0,       -- CC paid for jackpot tickets
  first_entry_at  timestamptz not null default now(),
  last_entry_at   timestamptz not null default now(),
  primary key (raffle_id, user_id)
);

create index if not exists raffle_entries_user_idx on public.raffle_entries (user_id);
create index if not exists raffle_entries_raffle_tickets_idx on public.raffle_entries (raffle_id, ticket_count desc);

-- ---------------------------------------------------------------------------
-- RAFFLE WINNERS
-- ---------------------------------------------------------------------------
create table if not exists public.raffle_winners (
  id                  uuid primary key default gen_random_uuid(),
  raffle_id           uuid not null references public.raffles(id) on delete cascade,
  user_id             uuid not null references public.users(id) on delete cascade,
  user_username       text not null,                 -- snapshot at draw time
  user_avatar_url     text,
  prize_kind          public.raffle_prize_kind not null,
  prize_value_cc      bigint not null,
  prize_skin_name     text,
  prize_image_url     text,
  -- provably fair proof
  server_seed         text not null,
  server_seed_hash    text not null,
  client_seed         text not null,
  winning_ticket_idx  bigint not null,               -- the global ticket index that won (0-based)
  total_tickets       bigint not null,
  -- ledger refs for payout
  ledger_id           bigint,                        -- if CC payout
  inventory_item_id   uuid,                          -- if skin payout (FK soft; not enforced for safety)
  created_at          timestamptz not null default now()
);

create index if not exists raffle_winners_raffle_idx on public.raffle_winners (raffle_id);
create index if not exists raffle_winners_user_idx on public.raffle_winners (user_id, created_at desc);
create index if not exists raffle_winners_created_idx on public.raffle_winners (created_at desc);

-- ---------------------------------------------------------------------------
-- DAILY CLAIMS  (24h cooldown + streak counter)
-- ---------------------------------------------------------------------------
create table if not exists public.raffle_daily_claims (
  user_id           uuid primary key references public.users(id) on delete cascade,
  last_claim_at     timestamptz not null,
  current_streak    int not null default 1,          -- consecutive daily claims
  longest_streak    int not null default 1,
  total_claims      bigint not null default 1
);

-- ---------------------------------------------------------------------------
-- RPC: enter raffle  (atomic; handles daily_drop free entry vs paid jackpot)
-- ---------------------------------------------------------------------------
create or replace function public.raffle_enter(
  p_raffle_id      uuid,
  p_user_id        uuid,
  p_tickets        int,                              -- number of tickets to buy
  p_idempotency_key text default null
)
returns table (
  ticket_count   bigint,
  total_tickets  bigint,
  cc_spent       bigint,
  was_replay     boolean
)
language plpgsql
security definer
as $$
declare
  v_raffle           public.raffles%rowtype;
  v_existing_entry   public.raffle_entries%rowtype;
  v_cost_cc          bigint;
  v_is_new_user      boolean;
  v_was_replay       boolean := false;
  v_apply_result     record;
begin
  if p_tickets <= 0 then
    raise exception 'must request at least 1 ticket';
  end if;

  -- lock the raffle row
  select * into v_raffle from public.raffles where id = p_raffle_id for update;

  if not found then
    raise exception 'raffle % not found', p_raffle_id;
  end if;

  if v_raffle.status <> 'active' then
    raise exception 'raffle % is not active (status: %)', p_raffle_id, v_raffle.status;
  end if;

  if v_raffle.draws_at <= now() then
    raise exception 'raffle % entry window is closed', p_raffle_id;
  end if;

  -- daily_drop: free, exactly 1 ticket per claim
  if v_raffle.kind = 'daily_drop' then
    if p_tickets <> 1 then
      raise exception 'daily_drop allows exactly 1 ticket per claim';
    end if;
    v_cost_cc := 0;
  else
    -- jackpot tier: CC-purchased
    if v_raffle.ticket_price_cc is null then
      raise exception 'raffle % has no ticket price configured', p_raffle_id;
    end if;
    v_cost_cc := v_raffle.ticket_price_cc * p_tickets;
  end if;

  -- get or create entry row
  select * into v_existing_entry
    from public.raffle_entries
   where raffle_id = p_raffle_id and user_id = p_user_id
     for update;

  v_is_new_user := not found;

  -- per-user ticket cap
  if v_raffle.max_tickets_per_user is not null then
    if coalesce(v_existing_entry.ticket_count, 0) + p_tickets > v_raffle.max_tickets_per_user then
      raise exception 'per-user ticket cap (%) exceeded for raffle %',
        v_raffle.max_tickets_per_user, p_raffle_id;
    end if;
  end if;

  -- pay (if cost > 0). wallet_apply handles idempotency + balance checks
  if v_cost_cc > 0 then
    select * into v_apply_result from public.wallet_apply(
      p_user_id,
      'bet_lock'::public.ledger_kind,
      -v_cost_cc,
      'raffles',
      p_raffle_id::text,
      p_idempotency_key,
      jsonb_build_object('tickets', p_tickets, 'raffle_kind', v_raffle.kind)
    );

    if v_apply_result.was_replay then
      -- idempotent retry — return existing state
      return query
        select coalesce(v_existing_entry.ticket_count, 0)::bigint,
               v_raffle.total_tickets,
               coalesce(v_existing_entry.cc_spent, 0)::bigint,
               true;
      return;
    end if;
  end if;

  -- upsert entry
  if v_is_new_user then
    insert into public.raffle_entries (raffle_id, user_id, ticket_count, cc_spent)
    values (p_raffle_id, p_user_id, p_tickets, v_cost_cc);
  else
    update public.raffle_entries
       set ticket_count = ticket_count + p_tickets,
           cc_spent     = cc_spent + v_cost_cc,
           last_entry_at = now()
     where raffle_id = p_raffle_id and user_id = p_user_id;
  end if;

  -- update raffle aggregates
  update public.raffles
     set total_tickets = total_tickets + p_tickets,
         total_participants = total_participants + case when v_is_new_user then 1 else 0 end,
         updated_at = now()
   where id = p_raffle_id;

  return query
    select (coalesce(v_existing_entry.ticket_count, 0) + p_tickets)::bigint,
           (v_raffle.total_tickets + p_tickets)::bigint,
           (coalesce(v_existing_entry.cc_spent, 0) + v_cost_cc)::bigint,
           false;
end
$$;

-- ---------------------------------------------------------------------------
-- RPC: daily claim  (24h cooldown + streak)
--   Returns rows whose meaning depends on outcome:
--     can_claim=false => cooldown still active; next_claim_at populated
--     can_claim=true  => entry created, streak updated
-- ---------------------------------------------------------------------------
create or replace function public.raffle_daily_claim(
  p_user_id   uuid,
  p_raffle_id uuid
)
returns table (
  current_streak  int,
  longest_streak  int,
  next_claim_at   timestamptz,
  was_claimed     boolean
)
language plpgsql
security definer
as $$
declare
  v_claim       public.raffle_daily_claims%rowtype;
  v_now         timestamptz := now();
  v_next        timestamptz;
  v_streak      int;
  v_longest     int;
begin
  select * into v_claim from public.raffle_daily_claims where user_id = p_user_id for update;

  if found then
    if v_claim.last_claim_at + interval '24 hours' > v_now then
      -- cooldown active
      return query select v_claim.current_streak, v_claim.longest_streak,
                          v_claim.last_claim_at + interval '24 hours', false;
      return;
    end if;
    -- streak continues if last claim was within 48h (one missed day = reset)
    if v_claim.last_claim_at + interval '48 hours' >= v_now then
      v_streak := v_claim.current_streak + 1;
    else
      v_streak := 1;
    end if;
    v_longest := greatest(v_claim.longest_streak, v_streak);
    update public.raffle_daily_claims
       set last_claim_at = v_now,
           current_streak = v_streak,
           longest_streak = v_longest,
           total_claims = total_claims + 1
     where user_id = p_user_id;
  else
    v_streak := 1;
    v_longest := 1;
    insert into public.raffle_daily_claims (user_id, last_claim_at, current_streak, longest_streak, total_claims)
    values (p_user_id, v_now, 1, 1, 1);
  end if;

  v_next := v_now + interval '24 hours';

  -- now actually enter the raffle (1 ticket; bonus on 7-day streak)
  perform public.raffle_enter(
    p_raffle_id,
    p_user_id,
    1,
    'daily_claim:' || p_user_id::text || ':' || extract(epoch from v_now)::bigint::text
  );

  -- 7-day streak bonus: +1 extra ticket
  if v_streak > 0 and v_streak % 7 = 0 then
    perform public.raffle_enter(
      p_raffle_id,
      p_user_id,
      1,
      'daily_streak_bonus:' || p_user_id::text || ':' || v_streak::text
    );
  end if;

  return query select v_streak, v_longest, v_next, true;
end
$$;

-- ---------------------------------------------------------------------------
-- RPC: draw raffle  (picks winner using provably fair seed reveal)
-- ---------------------------------------------------------------------------
create or replace function public.raffle_draw(
  p_raffle_id   uuid,
  p_server_seed text,            -- pre-committed seed, revealed now
  p_client_seed text             -- e.g. sha256 of concatenated entry timestamps
)
returns table (
  winner_user_id  uuid,
  winning_ticket  bigint,
  total_tickets   bigint
)
language plpgsql
security definer
as $$
declare
  v_raffle          public.raffles%rowtype;
  v_hmac_hex        text;
  v_winning_idx     bigint;
  v_running         bigint := 0;
  v_winner          record;
  v_payout_result   record;
  v_winner_winner_id uuid;
begin
  select * into v_raffle from public.raffles where id = p_raffle_id for update;

  if not found then raise exception 'raffle % not found', p_raffle_id; end if;
  if v_raffle.status <> 'active' then
    raise exception 'raffle % cannot be drawn from status %', p_raffle_id, v_raffle.status;
  end if;

  -- verify the revealed seed matches the committed hash
  if encode(digest(p_server_seed, 'sha256'), 'hex') <> v_raffle.server_seed_hash then
    raise exception 'server_seed does not match committed hash for raffle %', p_raffle_id;
  end if;

  if v_raffle.total_tickets = 0 then
    -- no entries — mark settled with no winner
    update public.raffles
       set status = 'settled', drawn_at = now(),
           server_seed = p_server_seed, client_seed = p_client_seed
     where id = p_raffle_id;
    return;
  end if;

  -- set drawing status to block new entries
  update public.raffles set status = 'drawing' where id = p_raffle_id;

  -- HMAC-SHA256(serverSeed, clientSeed) — first 8 hex chars give us 32 bits
  v_hmac_hex := encode(
    hmac(p_client_seed::bytea, p_server_seed::bytea, 'sha256'),
    'hex'
  );

  -- pick winning ticket index in [0, total_tickets)
  v_winning_idx := ('x' || substring(v_hmac_hex from 1 for 12))::bit(48)::bigint % v_raffle.total_tickets;

  -- walk through entries in stable order, find the user holding that ticket
  for v_winner in
    select e.user_id, e.ticket_count, u.username, u.avatar_url
      from public.raffle_entries e
      join public.users u on u.id = e.user_id
     where e.raffle_id = p_raffle_id
     order by e.first_entry_at, e.user_id
  loop
    if v_winning_idx < v_running + v_winner.ticket_count then
      -- this user wins
      v_winner_winner_id := v_winner.user_id;

      -- pay CC prize (skin payout TODO: extend with inventory write)
      if v_raffle.prize_kind = 'cc' then
        select * into v_payout_result from public.wallet_apply(
          v_winner.user_id,
          'reward'::public.ledger_kind,
          v_raffle.prize_value_cc,
          'raffles',
          p_raffle_id::text,
          'raffle_payout:' || p_raffle_id::text,
          jsonb_build_object('raffle_kind', v_raffle.kind)
        );
      end if;

      insert into public.raffle_winners (
        raffle_id, user_id, user_username, user_avatar_url,
        prize_kind, prize_value_cc, prize_skin_name, prize_image_url,
        server_seed, server_seed_hash, client_seed,
        winning_ticket_idx, total_tickets, ledger_id
      ) values (
        p_raffle_id, v_winner.user_id, v_winner.username, v_winner.avatar_url,
        v_raffle.prize_kind, v_raffle.prize_value_cc, v_raffle.prize_skin_name, v_raffle.prize_image_url,
        p_server_seed, v_raffle.server_seed_hash, p_client_seed,
        v_winning_idx, v_raffle.total_tickets, v_payout_result.ledger_id
      );

      update public.raffles
         set status = 'settled',
             drawn_at = now(),
             server_seed = p_server_seed,
             client_seed = p_client_seed
       where id = p_raffle_id;

      return query select v_winner_winner_id, v_winning_idx, v_raffle.total_tickets;
      return;
    end if;
    v_running := v_running + v_winner.ticket_count;
  end loop;

  raise exception 'draw failed to pick a winner (math error) for raffle %', p_raffle_id;
end
$$;

-- ---------------------------------------------------------------------------
-- RPC: grant wager tickets  (free tickets earned by playing games; idempotent)
--   Used by game settlement routes after a bet settles.
--   Bypasses payment (no CC deducted) and per-user cap.
-- ---------------------------------------------------------------------------
create or replace function public.raffle_grant_wager_tickets(
  p_raffle_id       uuid,
  p_user_id         uuid,
  p_tickets         int,
  p_idempotency_key text
)
returns void
language plpgsql
security definer
as $$
declare
  v_raffle         public.raffles%rowtype;
  v_existing_entry public.raffle_entries%rowtype;
  v_is_new_user    boolean;
  v_already_done   boolean;
begin
  if p_tickets <= 0 then return; end if;
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'idempotency_key required for wager ticket grants';
  end if;

  -- idempotency check via ledger (we write a zero-delta ledger row to mark)
  select exists(
    select 1 from public.ledger
     where user_id = p_user_id
       and idempotency_key = p_idempotency_key
  ) into v_already_done;
  if v_already_done then return; end if;

  select * into v_raffle from public.raffles where id = p_raffle_id for update;
  if not found or v_raffle.status <> 'active' then return; end if;

  select * into v_existing_entry
    from public.raffle_entries
   where raffle_id = p_raffle_id and user_id = p_user_id
     for update;
  v_is_new_user := not found;

  if v_is_new_user then
    insert into public.raffle_entries (raffle_id, user_id, ticket_count, cc_spent)
    values (p_raffle_id, p_user_id, p_tickets, 0);
  else
    update public.raffle_entries
       set ticket_count = ticket_count + p_tickets,
           last_entry_at = now()
     where raffle_id = p_raffle_id and user_id = p_user_id;
  end if;

  update public.raffles
     set total_tickets = total_tickets + p_tickets,
         total_participants = total_participants + case when v_is_new_user then 1 else 0 end,
         updated_at = now()
   where id = p_raffle_id;

  -- mark idempotency via a zero-delta ledger row (cheap; uses existing constraints)
  insert into public.ledger (user_id, kind, delta_cc, balance_after, ref_table, ref_id, idempotency_key, metadata)
  select p_user_id, 'reward'::public.ledger_kind, 0, w.balance_cc, 'raffle_wager_tickets', p_raffle_id::text,
         p_idempotency_key, jsonb_build_object('tickets', p_tickets, 'raffle_kind', v_raffle.kind)
    from public.wallets w where w.user_id = p_user_id;
end
$$;

-- pgcrypto for hmac/digest (already enabled in foundation, but reassert)
create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- RLS  (lock down; service role only for now)
-- ---------------------------------------------------------------------------
alter table public.raffles              enable row level security;
alter table public.raffle_entries       enable row level security;
alter table public.raffle_winners       enable row level security;
alter table public.raffle_daily_claims  enable row level security;

-- raffles + winners are publicly readable (everyone sees the active raffles + leaderboard)
drop policy if exists "raffles read all" on public.raffles;
create policy "raffles read all" on public.raffles for select using (true);

drop policy if exists "raffle_winners read all" on public.raffle_winners;
create policy "raffle_winners read all" on public.raffle_winners for select using (true);

-- entries + daily_claims are user-scoped reads via service role only
-- (Next.js server routes use service role and filter by current user)

-- ---------------------------------------------------------------------------
-- TRIGGERS
-- ---------------------------------------------------------------------------
drop trigger if exists raffles_touch on public.raffles;
create trigger raffles_touch
  before update on public.raffles
  for each row execute function public.touch_updated_at();
