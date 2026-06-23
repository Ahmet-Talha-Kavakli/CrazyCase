-- Fix: open_case_record_drop fed text literals into a case_drop_status column.
-- Re-create with explicit casts so the values resolve to the enum type.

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

  insert into public.case_drops (
    user_id, case_id, skin_id, value_cc,
    status,
    server_seed_hash, server_seed, client_seed, nonce, rng_raw,
    batch_id, batch_position, reel_winning_index, is_demo
  )
  values (
    case when p_is_demo then null else p_user_id end,
    p_case_id, p_skin_id, p_value_cc,
    (case when p_is_demo then 'demo' else 'pending' end)::public.case_drop_status,
    p_server_seed_hash, p_server_seed, p_client_seed, p_nonce, p_rng_raw,
    p_batch_id, p_batch_position, p_reel_winning_index, p_is_demo
  )
  returning id into v_drop_id;

  update public.cases set open_count = open_count + 1 where id = p_case_id;

  return query select v_drop_id, v_charged;
end
$$;
