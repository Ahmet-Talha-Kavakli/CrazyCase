-- Separate wallet debit from drop insertion so multi-open is atomic.
--
-- New RPCs:
--   case_batch_debit(p_user_id, p_total_cc, p_batch_id) — single debit for
--     the whole multi-open batch; idempotent on batch_id; raises clean error
--     if balance insufficient.
--   case_record_drop(...)  — pure drop insert + cases.open_count++,
--                            no wallet effect.
--
-- The old open_case_record_drop is kept for backward compatibility but no
-- longer used by the application.

create or replace function public.case_batch_debit(
  p_user_id   uuid,
  p_total_cc  bigint,
  p_batch_id  uuid
)
returns table (balance_after bigint)
language plpgsql
security definer
as $$
declare
  v_balance bigint;
begin
  -- wallet_apply is idempotent on the idempotency_key. Use the batch id so
  -- retries don't double-charge.
  perform public.wallet_apply(
    p_user_id,
    'bet_lock',
    -p_total_cc,
    'case_drops',
    p_batch_id::text,
    'case_batch:' || p_batch_id::text,
    jsonb_build_object('total_cc', p_total_cc, 'batch_id', p_batch_id)
  );

  select w.balance_cc into v_balance from public.wallets w where w.user_id = p_user_id;
  return query select v_balance;
end
$$;

create or replace function public.case_record_drop(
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
  p_is_demo            boolean
)
returns table (drop_id uuid)
language plpgsql
security definer
as $$
declare
  v_drop_id uuid;
begin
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

  return query select v_drop_id;
end
$$;
