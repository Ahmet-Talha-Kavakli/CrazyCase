-- ============================================================================
-- CrazyCase foundation schema
--   - users: mirror of Clerk users, source of identity in DB
--   - wallets: CC balance per user (integer cents, never floats)
--   - ledger: immutable double-entry style transaction log
--   - game_rounds: shared round metadata (provably fair seeds, crashpoint, etc.)
--   - game_bets: a user's stake in a round (CC mode; skin mode added later)
-- ============================================================================

create extension if not exists "pgcrypto";
create extension if not exists "citext";

-- ---------------------------------------------------------------------------
-- USERS  (Clerk is the source of truth; this table mirrors via webhook)
-- ---------------------------------------------------------------------------
create table if not exists public.users (
  id              uuid primary key default gen_random_uuid(),
  clerk_id        text unique not null,
  email           citext unique,
  username        text unique not null,
  avatar_url      text,
  level           integer not null default 1,
  xp              bigint  not null default 0,
  steam_id_64     text unique,            -- linked Steam account, nullable until link flow
  steam_trade_url text,                   -- for withdraws
  is_banned       boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists users_clerk_id_idx on public.users (clerk_id);
create index if not exists users_steam_id_idx on public.users (steam_id_64) where steam_id_64 is not null;

-- ---------------------------------------------------------------------------
-- WALLETS  (one row per user; CC balance as BIGINT cents)
-- ---------------------------------------------------------------------------
create table if not exists public.wallets (
  user_id          uuid primary key references public.users(id) on delete cascade,
  balance_cc       bigint not null default 0 check (balance_cc >= 0),
  locked_cc        bigint not null default 0 check (locked_cc >= 0),   -- in-flight bets
  lifetime_wager   bigint not null default 0,
  lifetime_profit  bigint not null default 0,
  updated_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- LEDGER  (immutable transaction log; every balance change goes through here)
-- ---------------------------------------------------------------------------
create type public.ledger_kind as enum (
  'signup_bonus',
  'deposit',
  'withdraw',
  'bet_lock',
  'bet_settle_win',
  'bet_settle_loss',
  'bet_settle_refund',
  'skin_buy',
  'skin_sell',
  'reward',
  'adjustment'
);

create table if not exists public.ledger (
  id              bigserial primary key,
  user_id         uuid not null references public.users(id) on delete cascade,
  kind            public.ledger_kind not null,
  delta_cc        bigint not null,                  -- signed; -lock, +win, etc.
  balance_after   bigint not null check (balance_after >= 0),
  ref_table       text,                              -- e.g. 'game_bets'
  ref_id          text,                              -- arbitrary string id of related row
  idempotency_key text,                              -- application-provided dedup key
  metadata        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);

create unique index if not exists ledger_idempotency_key_unique
  on public.ledger (user_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists ledger_user_created_idx
  on public.ledger (user_id, created_at desc);

create index if not exists ledger_ref_idx
  on public.ledger (ref_table, ref_id) where ref_table is not null;

-- ---------------------------------------------------------------------------
-- GAME ROUNDS  (one row per round across the 19 games)
-- ---------------------------------------------------------------------------
create type public.game_kind as enum (
  'crash',
  'crash_plus',
  'crash_battle',
  'lava',
  'roulette',
  'coinflip',
  'mines',
  'dice',
  'tower',
  'plinko',
  'wheel',
  'slot',
  'bingo',
  'jackpot',
  'case_opening',
  'case_battles',
  'sniper_battles',
  'upgrader',
  'contracts'
);

create table if not exists public.game_rounds (
  id                  uuid primary key default gen_random_uuid(),
  game                public.game_kind not null,
  round_number        bigint not null,
  server_seed_hash    text not null,                -- public commitment
  server_seed         text,                          -- revealed after the round
  client_seed         text,
  nonce               bigint not null default 0,
  result              jsonb not null default '{}'::jsonb,  -- e.g. { crashPoint: 2.34 }
  started_at          timestamptz not null default now(),
  ended_at            timestamptz,
  created_at          timestamptz not null default now(),
  unique (game, round_number)
);

create index if not exists game_rounds_game_started_idx
  on public.game_rounds (game, started_at desc);

-- ---------------------------------------------------------------------------
-- GAME BETS  (per-user stake/payout per round; supports CC and skin modes)
-- ---------------------------------------------------------------------------
create type public.bet_mode as enum ('cc', 'skin');
create type public.bet_status as enum ('placed', 'cashed_out', 'lost', 'refunded');

create table if not exists public.game_bets (
  id              uuid primary key default gen_random_uuid(),
  round_id        uuid not null references public.game_rounds(id) on delete cascade,
  user_id         uuid not null references public.users(id) on delete cascade,
  game            public.game_kind not null,
  mode            public.bet_mode not null,
  stake_cc        bigint not null check (stake_cc > 0),  -- equivalent CC value (skin mode uses appraised value)
  payout_cc       bigint not null default 0 check (payout_cc >= 0),
  multiplier      numeric(12, 4),                          -- final cashout multiplier (nullable for non-multiplier games)
  status          public.bet_status not null default 'placed',
  auto_cashout    numeric(12, 4),                          -- if set, automated cashout target
  payload         jsonb not null default '{}'::jsonb,      -- game-specific extras
  placed_at       timestamptz not null default now(),
  settled_at      timestamptz
);

create index if not exists game_bets_round_idx on public.game_bets (round_id);
create index if not exists game_bets_user_placed_idx on public.game_bets (user_id, placed_at desc);
create index if not exists game_bets_status_idx on public.game_bets (status) where status = 'placed';

-- ---------------------------------------------------------------------------
-- TRIGGERS  (updated_at, signup wallet bootstrap)
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end
$$;

drop trigger if exists users_touch on public.users;
create trigger users_touch
  before update on public.users
  for each row execute function public.touch_updated_at();

drop trigger if exists wallets_touch on public.wallets;
create trigger wallets_touch
  before update on public.wallets
  for each row execute function public.touch_updated_at();

-- bootstrap wallet + signup bonus on new user
-- 10,000 CC starter (matches V1 scope memory)
create or replace function public.bootstrap_new_user()
returns trigger
language plpgsql
security definer
as $$
begin
  insert into public.wallets (user_id, balance_cc)
  values (new.id, 10000);

  insert into public.ledger (user_id, kind, delta_cc, balance_after, idempotency_key, metadata)
  values (new.id, 'signup_bonus', 10000, 10000,
          'signup:' || new.id::text,
          jsonb_build_object('reason', 'V1 free-to-play starter'));

  return new;
end
$$;

drop trigger if exists users_bootstrap on public.users;
create trigger users_bootstrap
  after insert on public.users
  for each row execute function public.bootstrap_new_user();

-- ---------------------------------------------------------------------------
-- RPC: atomic balance change  (used by wallet package; idempotent)
-- ---------------------------------------------------------------------------
create or replace function public.wallet_apply(
  p_user_id          uuid,
  p_kind             public.ledger_kind,
  p_delta_cc         bigint,
  p_ref_table        text default null,
  p_ref_id           text default null,
  p_idempotency_key  text default null,
  p_metadata         jsonb default '{}'::jsonb
)
returns table (balance_after bigint, ledger_id bigint, was_replay boolean)
language plpgsql
security definer
as $$
declare
  v_existing public.ledger%rowtype;
  v_new_balance bigint;
  v_ledger_id bigint;
begin
  -- idempotency replay check
  if p_idempotency_key is not null then
    select * into v_existing
      from public.ledger
     where user_id = p_user_id
       and idempotency_key = p_idempotency_key
     limit 1;

    if found then
      return query select v_existing.balance_after, v_existing.id, true;
      return;
    end if;
  end if;

  -- lock wallet row
  update public.wallets
     set balance_cc = balance_cc + p_delta_cc,
         lifetime_wager  = lifetime_wager  + case when p_kind = 'bet_lock'        then -p_delta_cc else 0 end,
         lifetime_profit = lifetime_profit + case when p_kind = 'bet_settle_win'  then p_delta_cc else 0 end
   where user_id = p_user_id
   returning balance_cc into v_new_balance;

  if v_new_balance is null then
    raise exception 'wallet not found for user %', p_user_id;
  end if;

  if v_new_balance < 0 then
    raise exception 'insufficient balance for user % (delta %, would be %)',
      p_user_id, p_delta_cc, v_new_balance;
  end if;

  insert into public.ledger (user_id, kind, delta_cc, balance_after, ref_table, ref_id, idempotency_key, metadata)
  values (p_user_id, p_kind, p_delta_cc, v_new_balance, p_ref_table, p_ref_id, p_idempotency_key, p_metadata)
  returning id into v_ledger_id;

  return query select v_new_balance, v_ledger_id, false;
end
$$;

-- ---------------------------------------------------------------------------
-- RLS  (lock everything down; service role bypasses, edge functions use auth)
-- ---------------------------------------------------------------------------
alter table public.users      enable row level security;
alter table public.wallets    enable row level security;
alter table public.ledger     enable row level security;
alter table public.game_rounds enable row level security;
alter table public.game_bets  enable row level security;

-- public read on game_rounds (everyone can see the round timeline / history)
drop policy if exists "game_rounds read all" on public.game_rounds;
create policy "game_rounds read all"
  on public.game_rounds
  for select
  using (true);

-- everything else is service-role only for now (Next.js server routes use service role)
-- once we have Supabase JWT integration with Clerk, refine with user-scoped policies.
