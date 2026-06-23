-- ============================================================================
-- CrazyCase case opening schema
--   - cases:       catalog of openable cases (price, art, category)
--   - case_items:  weighted skin pool per case (provably fair source of truth)
--   - case_drops:  immutable log of every spin (PF seeds, won item, settlement)
-- ============================================================================

-- ---------------------------------------------------------------------------
-- CASES (catalog)
-- ---------------------------------------------------------------------------
create type public.case_category as enum (
  'popular',
  'starter',
  'budget',
  'premium',
  'knife',
  'themed',
  'event'
);

create table if not exists public.cases (
  id              uuid primary key default gen_random_uuid(),
  slug            text unique not null,
  name            text not null,
  category        public.case_category not null default 'popular',
  price_cc        bigint not null check (price_cc > 0),
  image_url       text not null,
  description     text,
  -- Featured surfaces it in promo slots / hero banners.
  is_featured     boolean not null default false,
  is_active       boolean not null default true,
  -- Tracked for "🔥 HOT" / "TRENDING" badges. Updated by the open RPC.
  open_count      bigint not null default 0,
  metadata        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists cases_active_idx on public.cases (is_active, category, price_cc);
create index if not exists cases_featured_idx on public.cases (is_featured) where is_active = true;
create index if not exists cases_open_count_idx on public.cases (open_count desc) where is_active = true;

drop trigger if exists cases_touch on public.cases;
create trigger cases_touch
  before update on public.cases
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- CASE_ITEMS (pool — weighted skin slots inside a case)
-- ---------------------------------------------------------------------------
-- weight is the per-item weight on the cumulative axis. The mapper normalises
-- against the sum of weights in the case (so weights don't need to sum to any
-- specific total — keeps editing flexible). Ordering of items in the pool is
-- part of the provably-fair verification contract — preserve insertion order.
create table if not exists public.case_items (
  id              uuid primary key default gen_random_uuid(),
  case_id         uuid not null references public.cases(id) on delete cascade,
  skin_id         uuid not null references public.skins(id) on delete restrict,
  weight          bigint not null check (weight > 0),
  -- "Display only" position so the case detail UI can group/order items.
  -- The PF roll is independent of this (it uses pool insertion order).
  position        integer not null default 0,
  created_at      timestamptz not null default now()
);

-- Each skin appears at most once per case.
create unique index if not exists case_items_case_skin_unique
  on public.case_items (case_id, skin_id);
create index if not exists case_items_case_idx on public.case_items (case_id, position);

-- ---------------------------------------------------------------------------
-- CASE_DROPS (immutable log of every case open)
-- ---------------------------------------------------------------------------
-- Each row = one spin (1× or one cell of a multi-open). When demo=true the
-- row still logs the spin for analytics, but no wallet move occurs and the
-- awarded inventory id is null.
create type public.case_drop_status as enum (
  'pending',     -- spin happened, awaiting sell/keep decision
  'kept',        -- moved to user_inventory
  'sold',        -- exchanged for CC back to wallet
  'demo'         -- demo mode, no economic effect
);

create table if not exists public.case_drops (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid references public.users(id) on delete set null, -- null when guest demo
  case_id             uuid not null references public.cases(id) on delete restrict,
  skin_id             uuid not null references public.skins(id) on delete restrict,
  -- The won skin's spot value at drop time (for accurate sell math + history).
  value_cc            bigint not null check (value_cc >= 0),
  status              public.case_drop_status not null default 'pending',
  -- If kept, this references the user_inventory row.
  inventory_id        uuid references public.user_inventory(id) on delete set null,
  -- Provably-fair audit trail.
  server_seed_hash    text not null,
  server_seed         text not null,           -- revealed at drop time (per-drop seed)
  client_seed         text not null,
  nonce               bigint not null,
  rng_raw             text not null,            -- HMAC-SHA256 hex output
  -- For multi-open: groups N drops opened in the same UI action.
  batch_id            uuid,
  batch_position      integer,
  -- Spin display ordinal in the reel (PF reel build is deterministic per drop).
  reel_winning_index  integer,
  is_demo             boolean not null default false,
  created_at          timestamptz not null default now(),
  settled_at          timestamptz
);

create index if not exists case_drops_user_idx
  on public.case_drops (user_id, created_at desc) where user_id is not null;
create index if not exists case_drops_case_idx on public.case_drops (case_id, created_at desc);
create index if not exists case_drops_batch_idx on public.case_drops (batch_id) where batch_id is not null;
create index if not exists case_drops_pending_idx
  on public.case_drops (user_id, status) where status = 'pending';

-- ---------------------------------------------------------------------------
-- RPC: open_case  (single drop; multi-open calls this N times with same batch_id)
-- ---------------------------------------------------------------------------
-- Inputs are pre-computed by the route handler (PF resolution happens in JS
-- where the @crazycase/game-case-opening engine lives — keeps DB simple).
-- This function ONLY records the drop, debits wallet, picks house-stock skin
-- (if kept later), and increments the case open_count. It assumes the route
-- has already determined which case_items row was won.
create or replace function public.open_case_record_drop(
  p_user_id            uuid,
  p_case_id            uuid,
  p_skin_id            uuid,
  p_value_cc           bigint,
  p_server_seed_hash   text,
  p_server_seed        text,
  p_client_seed        text,
  p_nonce              bigint,
  p_rng_raw            text,
  p_batch_id           uuid,
  p_batch_position     integer,
  p_reel_winning_index integer,
  p_is_demo            boolean,
  p_case_price_cc      bigint
)
returns table (
  drop_id    uuid,
  charged_cc bigint
)
language plpgsql
security definer
as $$
declare
  v_drop_id  uuid;
  v_charged  bigint := 0;
begin
  -- 1) Charge the user (unless demo) via the wallet_apply ledger function.
  if not p_is_demo then
    perform public.wallet_apply(
      p_user_id,
      'bet_lock',
      -p_case_price_cc,
      'case_drops',
      p_batch_id::text,
      'case_open:' || p_batch_id::text || ':' || p_batch_position::text,
      jsonb_build_object('case_id', p_case_id, 'demo', false)
    );
    v_charged := p_case_price_cc;
  end if;

  -- 2) Insert the drop row.
  insert into public.case_drops (
    user_id, case_id, skin_id, value_cc,
    status,
    server_seed_hash, server_seed, client_seed, nonce, rng_raw,
    batch_id, batch_position, reel_winning_index, is_demo
  )
  values (
    case when p_is_demo then null else p_user_id end,
    p_case_id, p_skin_id, p_value_cc,
    case when p_is_demo then 'demo' else 'pending' end,
    p_server_seed_hash, p_server_seed, p_client_seed, p_nonce, p_rng_raw,
    p_batch_id, p_batch_position, p_reel_winning_index, p_is_demo
  )
  returning id into v_drop_id;

  -- 3) Track open count for "🔥 HOT" / trending.
  update public.cases set open_count = open_count + 1 where id = p_case_id;

  return query select v_drop_id, v_charged;
end
$$;

-- ---------------------------------------------------------------------------
-- RPC: sell_case_drop  (settles a pending drop -> wallet credit)
-- ---------------------------------------------------------------------------
create or replace function public.sell_case_drop(
  p_user_id  uuid,
  p_drop_id  uuid
)
returns table (
  credited_cc bigint,
  new_status  public.case_drop_status
)
language plpgsql
security definer
as $$
declare
  v_drop record;
  v_credit bigint := 0;
begin
  select id, user_id, value_cc, status into v_drop
    from public.case_drops
    where id = p_drop_id
    for update;

  if not found then
    raise exception 'case drop % not found', p_drop_id;
  end if;
  if v_drop.user_id is null or v_drop.user_id <> p_user_id then
    raise exception 'case drop % does not belong to user', p_drop_id;
  end if;
  if v_drop.status <> 'pending' then
    raise exception 'case drop % already settled (%)', p_drop_id, v_drop.status;
  end if;

  v_credit := v_drop.value_cc;

  perform public.wallet_apply(
    p_user_id,
    'skin_sell',
    v_credit,
    'case_drops',
    p_drop_id::text,
    'case_sell:' || p_drop_id::text,
    jsonb_build_object('drop_id', p_drop_id)
  );

  update public.case_drops
     set status = 'sold',
         settled_at = now()
   where id = p_drop_id;

  return query select v_credit, 'sold'::public.case_drop_status;
end
$$;

-- ---------------------------------------------------------------------------
-- RPC: keep_case_drop  (moves drop -> user_inventory)
-- ---------------------------------------------------------------------------
create or replace function public.keep_case_drop(
  p_user_id  uuid,
  p_drop_id  uuid
)
returns table (
  inventory_id uuid,
  new_status   public.case_drop_status
)
language plpgsql
security definer
as $$
declare
  v_drop record;
  v_inv_id uuid;
begin
  select id, user_id, skin_id, value_cc, status into v_drop
    from public.case_drops
    where id = p_drop_id
    for update;

  if not found then
    raise exception 'case drop % not found', p_drop_id;
  end if;
  if v_drop.user_id is null or v_drop.user_id <> p_user_id then
    raise exception 'case drop % does not belong to user', p_drop_id;
  end if;
  if v_drop.status <> 'pending' then
    raise exception 'case drop % already settled (%)', p_drop_id, v_drop.status;
  end if;

  insert into public.user_inventory
    (user_id, skin_id, acquired_price_cc, current_value_cc, source, source_ref, status)
  values
    (p_user_id, v_drop.skin_id, v_drop.value_cc, v_drop.value_cc,
     'case_open', p_drop_id::text, 'available')
  returning id into v_inv_id;

  update public.case_drops
     set status = 'kept',
         inventory_id = v_inv_id,
         settled_at = now()
   where id = p_drop_id;

  return query select v_inv_id, 'kept'::public.case_drop_status;
end
$$;

-- ---------------------------------------------------------------------------
-- RLS  (Clerk JWT -> users.id mapping happens in route handlers via service role.
--       Public read for catalog; user-owned reads for drops history.)
-- ---------------------------------------------------------------------------
alter table public.cases       enable row level security;
alter table public.case_items  enable row level security;
alter table public.case_drops  enable row level security;

drop policy if exists "cases read all" on public.cases;
create policy "cases read all"
  on public.cases for select
  using (is_active = true);

drop policy if exists "case_items read all" on public.case_items;
create policy "case_items read all"
  on public.case_items for select
  using (true);

-- case_drops: only the owner can see their own drops via direct queries.
-- API routes that aggregate global recent drops use the service role.
drop policy if exists "case_drops owner read" on public.case_drops;
create policy "case_drops owner read"
  on public.case_drops for select
  using (
    user_id is not null
    and exists (
      select 1 from public.users u
       where u.id = case_drops.user_id
         and u.clerk_id = auth.jwt() ->> 'sub'
    )
  );
