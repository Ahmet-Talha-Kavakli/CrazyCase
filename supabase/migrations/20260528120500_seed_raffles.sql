-- ============================================================================
-- Seed initial raffles: 1 daily drop + 3 jackpot tiers (rookie/pro/legend).
-- All four are perpetual; the draw job creates the next instance after settle.
--
-- Server seeds here are placeholders that are immediately rotated by the first
-- run of /api/raffles/admin/rotate-seeds (or you can rotate them manually).
-- The committed hash is sha256(server_seed).
-- ============================================================================

-- Helper: next Sunday 20:00 UTC from now()
create or replace function public._next_sunday_20utc()
returns timestamptz
language sql
stable
as $$
  select date_trunc('day', now() at time zone 'utc')::timestamptz
       + ((7 - extract(dow from now() at time zone 'utc')::int) % 7 || ' days')::interval
       + interval '20 hours';
$$;

-- Helper: tomorrow midnight UTC
create or replace function public._tomorrow_midnight_utc()
returns timestamptz
language sql
stable
as $$
  select (date_trunc('day', now() at time zone 'utc') + interval '1 day')::timestamptz;
$$;

-- Insert daily drop (free, 24h cycle)
insert into public.raffles (
  kind, status, title, subtitle,
  prize_kind, prize_value_cc, prize_skin_name, prize_image_url,
  ticket_price_cc, max_tickets_per_user,
  server_seed_hash,
  opens_at, draws_at
)
select
  'daily_drop'::public.raffle_kind, 'active', 'Daily Drop', '24 saatte bir ücretsiz çekiliş',
  'cc'::public.raffle_prize_kind, 50000, null, null,
  null, null,
  encode(digest(gen_random_uuid()::text, 'sha256'), 'hex'),
  now(), public._tomorrow_midnight_utc()
where not exists (
  select 1 from public.raffles where kind = 'daily_drop' and status = 'active'
);

-- Rookie jackpot — 1000 CC/ticket, ~$25 prize
insert into public.raffles (
  kind, status, title, subtitle,
  prize_kind, prize_value_cc, prize_skin_name, prize_image_url,
  ticket_price_cc, max_tickets_per_user,
  server_seed_hash,
  opens_at, draws_at
)
select
  'jackpot_rookie'::public.raffle_kind, 'active', 'Rookie Jackpot', 'Haftalık — başlangıç seviye',
  'cc'::public.raffle_prize_kind, 250000, 'AK-47 | Redline (Field-Tested)', null,
  1000, 100,
  encode(digest(gen_random_uuid()::text, 'sha256'), 'hex'),
  now(), public._next_sunday_20utc()
where not exists (
  select 1 from public.raffles where kind = 'jackpot_rookie' and status = 'active'
);

-- Pro jackpot — 5000 CC/ticket, ~$150 prize
insert into public.raffles (
  kind, status, title, subtitle,
  prize_kind, prize_value_cc, prize_skin_name, prize_image_url,
  ticket_price_cc, max_tickets_per_user,
  server_seed_hash,
  opens_at, draws_at
)
select
  'jackpot_pro'::public.raffle_kind, 'active', 'Pro Jackpot', 'Haftalık — orta seviye, büyük ödül',
  'cc'::public.raffle_prize_kind, 1500000, 'AWP | Asiimov (Field-Tested)', null,
  5000, 50,
  encode(digest(gen_random_uuid()::text, 'sha256'), 'hex'),
  now(), public._next_sunday_20utc()
where not exists (
  select 1 from public.raffles where kind = 'jackpot_pro' and status = 'active'
);

-- Legend jackpot — 25000 CC/ticket, ~$1000 prize
insert into public.raffles (
  kind, status, title, subtitle,
  prize_kind, prize_value_cc, prize_skin_name, prize_image_url,
  ticket_price_cc, max_tickets_per_user,
  server_seed_hash,
  opens_at, draws_at
)
select
  'jackpot_legend'::public.raffle_kind, 'active', 'Legend Jackpot', 'Haftalık — en üst tier, hayalindeki bıçak',
  'cc'::public.raffle_prize_kind, 10000000, 'Karambit | Doppler (Factory New)', null,
  25000, 25,
  encode(digest(gen_random_uuid()::text, 'sha256'), 'hex'),
  now(), public._next_sunday_20utc()
where not exists (
  select 1 from public.raffles where kind = 'jackpot_legend' and status = 'active'
);
