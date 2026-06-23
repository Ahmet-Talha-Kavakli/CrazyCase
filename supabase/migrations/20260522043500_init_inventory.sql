-- ============================================================================
-- CrazyCase inventory schema
--   - skins:           catalog of available CS2 items (price, rarity, images)
--   - user_inventory:  per-user instances of catalog items (each row = 1 owned skin)
--   - inventory_locks: skin instances reserved for in-flight bets (atomic lock/unlock)
--   - house_stock:     skins available for skin-mode payouts
-- ============================================================================

create extension if not exists "pg_trgm";

-- ---------------------------------------------------------------------------
-- SKIN CATALOG
-- ---------------------------------------------------------------------------
create type public.skin_rarity as enum (
  'consumer',         -- white
  'industrial',       -- light blue
  'milspec',          -- blue
  'restricted',       -- purple
  'classified',       -- pink
  'covert',           -- red
  'contraband',       -- yellow
  'extraordinary'
);

create type public.skin_category as enum (
  'pistol',
  'smg',
  'rifle',
  'sniper',
  'shotgun',
  'machinegun',
  'knife',
  'gloves',
  'sticker',
  'agent',
  'graffiti',
  'patch',
  'music_kit',
  'case',
  'capsule',
  'other'
);

create table if not exists public.skins (
  id              uuid primary key default gen_random_uuid(),
  external_id     text unique not null,
  name            text not null,
  weapon          text,
  finish          text,
  category        public.skin_category not null,
  rarity          public.skin_rarity not null,
  is_stattrak     boolean not null default false,
  is_souvenir     boolean not null default false,
  price_cc        bigint not null check (price_cc > 0),
  image_url       text,
  icon_url        text,
  collection      text,
  description     text,
  is_tradable     boolean not null default true,
  is_active       boolean not null default true,
  metadata        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists skins_rarity_price_idx on public.skins (rarity, price_cc);
create index if not exists skins_category_idx on public.skins (category);
create index if not exists skins_price_idx on public.skins (price_cc) where is_active = true;
create index if not exists skins_name_trgm_idx on public.skins using gin (name gin_trgm_ops);

drop trigger if exists skins_touch on public.skins;
create trigger skins_touch
  before update on public.skins
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- USER INVENTORY
-- ---------------------------------------------------------------------------
create type public.inventory_source as enum (
  'case_open',
  'shop_buy',
  'game_win',
  'trade_up',
  'contract',
  'upgrade',
  'admin_grant',
  'starter_pack'
);

create type public.inventory_status as enum (
  'available',
  'locked',
  'pending_withdraw',
  'withdrawn',
  'sold',
  'lost_in_bet'
);

create table if not exists public.user_inventory (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.users(id) on delete cascade,
  skin_id         uuid not null references public.skins(id) on delete restrict,
  acquired_price_cc bigint not null check (acquired_price_cc >= 0),
  current_value_cc bigint not null check (current_value_cc >= 0),
  source          public.inventory_source not null,
  source_ref      text,
  status          public.inventory_status not null default 'available',
  acquired_at     timestamptz not null default now(),
  consumed_at     timestamptz,
  metadata        jsonb not null default '{}'::jsonb
);

create index if not exists user_inventory_user_status_idx
  on public.user_inventory (user_id, status, acquired_at desc);

create index if not exists user_inventory_user_value_idx
  on public.user_inventory (user_id, current_value_cc desc)
  where status = 'available';

create index if not exists user_inventory_skin_idx
  on public.user_inventory (skin_id) where status = 'available';

-- ---------------------------------------------------------------------------
-- INVENTORY LOCKS
-- ---------------------------------------------------------------------------
create table if not exists public.inventory_locks (
  id              uuid primary key default gen_random_uuid(),
  bet_id          uuid not null references public.game_bets(id) on delete cascade,
  inventory_id    uuid not null references public.user_inventory(id) on delete cascade,
  user_id         uuid not null references public.users(id) on delete cascade,
  locked_value_cc bigint not null check (locked_value_cc >= 0),
  created_at      timestamptz not null default now(),
  released_at     timestamptz,
  release_kind    text
);

create unique index if not exists inventory_locks_active_inventory_unique
  on public.inventory_locks (inventory_id)
  where released_at is null;

create index if not exists inventory_locks_bet_idx on public.inventory_locks (bet_id);

-- ---------------------------------------------------------------------------
-- HOUSE STOCK  (skins available for payout / shop sale)
-- ---------------------------------------------------------------------------
create table if not exists public.house_stock (
  id              uuid primary key default gen_random_uuid(),
  skin_id         uuid not null references public.skins(id) on delete restrict,
  current_value_cc bigint not null check (current_value_cc >= 0),
  source          text not null,
  source_ref      text,
  is_available    boolean not null default true,
  created_at      timestamptz not null default now(),
  consumed_at     timestamptz
);

create index if not exists house_stock_available_idx
  on public.house_stock (current_value_cc)
  where is_available = true;

create index if not exists house_stock_skin_idx
  on public.house_stock (skin_id) where is_available = true;

-- ---------------------------------------------------------------------------
-- RPC: lock_skins_for_bet
-- ---------------------------------------------------------------------------
create or replace function public.lock_skins_for_bet(
  p_user_id        uuid,
  p_bet_id         uuid,
  p_inventory_ids  uuid[]
)
returns table (total_locked_cc bigint, locked_count integer)
language plpgsql
security definer
as $$
declare
  v_total bigint := 0;
  v_count integer := 0;
  v_row record;
begin
  for v_row in
    select id, current_value_cc
      from public.user_inventory
     where id = any(p_inventory_ids)
       and user_id = p_user_id
       and status = 'available'
     for update
  loop
    update public.user_inventory
       set status = 'locked',
           consumed_at = now()
     where id = v_row.id;

    insert into public.inventory_locks (bet_id, inventory_id, user_id, locked_value_cc)
    values (p_bet_id, v_row.id, p_user_id, v_row.current_value_cc);

    v_total := v_total + v_row.current_value_cc;
    v_count := v_count + 1;
  end loop;

  if v_count <> array_length(p_inventory_ids, 1) then
    raise exception 'lock failed: % of % skins available for user %',
      v_count, array_length(p_inventory_ids, 1), p_user_id;
  end if;

  return query select v_total, v_count;
end
$$;

-- ---------------------------------------------------------------------------
-- RPC: settle_skin_bet_win  (Hepsi skin payout strategy)
-- ---------------------------------------------------------------------------
create or replace function public.settle_skin_bet_win(
  p_bet_id         uuid,
  p_user_id        uuid,
  p_payout_cc      bigint,
  p_multiplier     numeric
)
returns table (
  skins_returned     integer,
  skins_awarded      integer,
  cc_residual        bigint,
  awarded_skin_ids   uuid[]
)
language plpgsql
security definer
as $$
declare
  v_returned integer := 0;
  v_awarded  integer := 0;
  v_target   bigint := p_payout_cc;
  v_taken    bigint := 0;
  v_pick     record;
  v_new_inv_id uuid;
  v_awarded_ids uuid[] := array[]::uuid[];
  v_residual bigint;
  v_tolerance bigint := greatest(p_payout_cc / 20, 1);
begin
  for v_pick in
    select il.inventory_id, il.locked_value_cc
      from public.inventory_locks il
     where il.bet_id = p_bet_id
       and il.released_at is null
  loop
    update public.user_inventory
       set status = 'available',
           consumed_at = null,
           current_value_cc = v_pick.locked_value_cc
     where id = v_pick.inventory_id;

    update public.inventory_locks
       set released_at = now(),
           release_kind = 'won'
     where bet_id = p_bet_id
       and inventory_id = v_pick.inventory_id;

    v_returned := v_returned + 1;
  end loop;

  while v_taken < v_target loop
    select id, skin_id, current_value_cc
      into v_pick
      from public.house_stock
     where is_available = true
       and current_value_cc <= (v_target - v_taken) + v_tolerance
     order by current_value_cc desc
     limit 1
     for update skip locked;

    exit when not found;

    insert into public.user_inventory
      (user_id, skin_id, acquired_price_cc, current_value_cc, source, source_ref, status)
    values
      (p_user_id, v_pick.skin_id, v_pick.current_value_cc, v_pick.current_value_cc,
       'game_win', p_bet_id::text, 'available')
    returning id into v_new_inv_id;

    v_awarded_ids := array_append(v_awarded_ids, v_new_inv_id);

    update public.house_stock
       set is_available = false,
           consumed_at = now()
     where id = v_pick.id;

    v_taken := v_taken + v_pick.current_value_cc;
    v_awarded := v_awarded + 1;

    exit when v_awarded > 100;
  end loop;

  v_residual := v_target - v_taken;

  if v_residual <> 0 then
    perform public.wallet_apply(
      p_user_id,
      'bet_settle_win',
      v_residual,
      'game_bets',
      p_bet_id::text,
      'skin_residual:' || p_bet_id::text,
      jsonb_build_object('multiplier', p_multiplier, 'skin_awarded_value', v_taken)
    );
  end if;

  return query select v_returned, v_awarded, v_residual, v_awarded_ids;
end
$$;

-- ---------------------------------------------------------------------------
-- RPC: settle_skin_bet_loss
-- ---------------------------------------------------------------------------
create or replace function public.settle_skin_bet_loss(p_bet_id uuid)
returns table (skins_lost integer, total_value_cc bigint)
language plpgsql
security definer
as $$
declare
  v_count integer := 0;
  v_total bigint := 0;
  v_row record;
begin
  for v_row in
    select il.inventory_id, il.locked_value_cc, inv.skin_id
      from public.inventory_locks il
      join public.user_inventory inv on inv.id = il.inventory_id
     where il.bet_id = p_bet_id
       and il.released_at is null
     for update
  loop
    update public.user_inventory
       set status = 'lost_in_bet'
     where id = v_row.inventory_id;

    update public.inventory_locks
       set released_at = now(),
           release_kind = 'lost'
     where bet_id = p_bet_id
       and inventory_id = v_row.inventory_id;

    insert into public.house_stock (skin_id, current_value_cc, source, source_ref)
    values (v_row.skin_id, v_row.locked_value_cc, 'lost_bet', p_bet_id::text);

    v_count := v_count + 1;
    v_total := v_total + v_row.locked_value_cc;
  end loop;

  return query select v_count, v_total;
end
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.skins             enable row level security;
alter table public.user_inventory    enable row level security;
alter table public.inventory_locks   enable row level security;
alter table public.house_stock       enable row level security;

drop policy if exists "skins read all" on public.skins;
create policy "skins read all"
  on public.skins
  for select
  using (is_active = true);
