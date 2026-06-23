-- Starter inventory for new signups.
--
-- On user creation we already grant 10000 CC starter (signup_bonus). To make
-- skin-mode games (contracts, upgrader, dice, etc.) usable without first
-- requiring the player to open a case, we also drop 10 random low-tier skins
-- into their inventory.
--
-- Skins are picked uniformly at random from the cheapest 60% of the catalog
-- (so starters can't roll a knife/glove on signup). All marked as 'starter_pack'.

create or replace function public.bootstrap_new_user()
returns trigger
language plpgsql
security definer
as $$
declare
  v_skin_id uuid;
  v_price bigint;
  v_picked int := 0;
  v_target_count constant int := 10;
  v_cheap_cutoff_pct constant numeric := 0.6;
  v_cheap_cutoff_cc bigint;
begin
  -- Wallet seed (unchanged)
  insert into public.wallets (user_id, balance_cc)
  values (new.id, 10000)
  on conflict (user_id) do nothing;

  insert into public.ledger (user_id, kind, delta_cc, balance_after, idempotency_key, metadata)
  values (new.id, 'signup_bonus', 10000, 10000,
          'signup:' || new.id::text,
          jsonb_build_object('reason', 'V1 free-to-play starter'))
  on conflict (idempotency_key) do nothing;

  -- Starter inventory: 10 random skins from the cheapest 60% of the catalog.
  -- Resolve the price cutoff once.
  select price_cc into v_cheap_cutoff_cc
    from public.skins
    where is_active = true and is_tradable = true
    order by price_cc asc
    offset (
      (select count(*) * v_cheap_cutoff_pct
         from public.skins
        where is_active = true and is_tradable = true)::int
    )
    limit 1;

  -- Defensive default if catalog is tiny.
  if v_cheap_cutoff_cc is null then
    v_cheap_cutoff_cc := 100000; -- $1000
  end if;

  -- Award v_target_count picks. Each pick is independent random (no dedup).
  while v_picked < v_target_count loop
    select id, price_cc into v_skin_id, v_price
      from public.skins
      where is_active = true
        and is_tradable = true
        and price_cc <= v_cheap_cutoff_cc
      order by random()
      limit 1;

    exit when v_skin_id is null;

    insert into public.user_inventory
      (user_id, skin_id, acquired_price_cc, current_value_cc, source, source_ref, status)
    values
      (new.id, v_skin_id, v_price, v_price,
       'starter_pack', 'signup:' || new.id::text, 'available');

    v_picked := v_picked + 1;
  end loop;

  return new;
end
$$;

-- Backfill: any existing users with no inventory items still need a starter
-- bundle (otherwise the contracts page will permanently gate them). Skip
-- users that already own anything to avoid duplicates.
do $$
declare
  v_user record;
  v_skin_id uuid;
  v_price bigint;
  v_picked int;
  v_cheap_cutoff_cc bigint;
begin
  select price_cc into v_cheap_cutoff_cc
    from public.skins
    where is_active = true and is_tradable = true
    order by price_cc asc
    offset (
      (select count(*) * 0.6
         from public.skins
        where is_active = true and is_tradable = true)::int
    )
    limit 1;
  if v_cheap_cutoff_cc is null then
    v_cheap_cutoff_cc := 100000;
  end if;

  for v_user in
    select u.id
      from public.users u
      left join public.user_inventory inv on inv.user_id = u.id
     where inv.id is null
  loop
    v_picked := 0;
    while v_picked < 10 loop
      select id, price_cc into v_skin_id, v_price
        from public.skins
        where is_active = true
          and is_tradable = true
          and price_cc <= v_cheap_cutoff_cc
        order by random()
        limit 1;
      exit when v_skin_id is null;

      insert into public.user_inventory
        (user_id, skin_id, acquired_price_cc, current_value_cc, source, source_ref, status)
      values
        (v_user.id, v_skin_id, v_price, v_price,
         'starter_pack', 'backfill:' || v_user.id::text, 'available');

      v_picked := v_picked + 1;
    end loop;
  end loop;
end
$$;
