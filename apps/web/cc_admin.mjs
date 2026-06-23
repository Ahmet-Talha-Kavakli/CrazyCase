import pg from 'pg';
import { readFileSync } from 'node:fs';
const env = readFileSync('.env.local','utf8');
for (const line of env.split('\n')) { const m=line.match(/^([A-Z0-9_]+)=(.*)$/); if(m) process.env[m[1]]??=m[2].replace(/^["']|["']$/g,''); }
const { Client } = pg;
const c = new Client({ connectionString: process.env.DIRECT_URL, ssl:{rejectUnauthorized:false} });
await c.connect();

const TARGET_CC = 10_000_000n;          // $100,000 in cents
const USERNAME  = 'admin';
const EMAIL     = 'admin@crazycase.local';
const CLERK_ID  = 'admin_local_seed';

try {
  await c.query('begin');

  let r = await c.query('select id from public.users where clerk_id=$1', [CLERK_ID]);
  let userId, created=false;

  if (r.rowCount) {
    userId = r.rows[0].id;
    console.log('FOUND existing admin user', userId);
  } else {
    // The live bootstrap trigger has a broken ON CONFLICT spec; bypass it for this insert,
    // then perform the wallet + ledger bootstrap manually & correctly.
    await c.query('alter table public.users disable trigger users_bootstrap');
    try {
      const ins = await c.query(
        'insert into public.users (clerk_id, email, username) values ($1,$2,$3) returning id',
        [CLERK_ID, EMAIL, USERNAME]
      );
      userId = ins.rows[0].id; created = true;
    } finally {
      await c.query('alter table public.users enable trigger users_bootstrap');
    }
    // manual wallet seed (starts at 0; we top up to target below)
    await c.query('insert into public.wallets (user_id, balance_cc) values ($1, 0)', [userId]);
    console.log('CREATED admin user (trigger bypassed)', userId);
  }

  const wb = await c.query('select balance_cc::text from public.wallets where user_id=$1', [userId]);
  const current = BigInt(wb.rows[0].balance_cc);
  const delta = TARGET_CC - current;
  console.log('current_cc:', current.toString(), 'delta_cc:', delta.toString());

  if (delta !== 0n) {
    const ap = await c.query(
      "select * from public.wallet_apply($1,'adjustment'::public.ledger_kind,$2::bigint,null,null,$3,$4::jsonb)",
      [userId, delta.toString(), 'admin-seed-100k', JSON.stringify({ reason:'admin seed to $100,000' })]
    );
    console.log('wallet_apply:', JSON.stringify(ap.rows[0]));
  } else {
    console.log('already at target');
  }

  await c.query('commit');

  const fin = await c.query('select clerk_id, username, email from public.users where id=$1', [userId]);
  const fb  = await c.query('select balance_cc::text from public.wallets where user_id=$1', [userId]);
  const cc  = BigInt(fb.rows[0].balance_cc);
  console.log('--- DONE ---');
  console.log('user:', JSON.stringify(fin.rows[0]));
  console.log('balance_cc:', cc.toString(), '=> $' + (Number(cc)/100).toLocaleString('en-US'));
} catch (e) {
  await c.query('rollback');
  console.error('FAILED:', e.message);
  process.exitCode = 1;
} finally {
  await c.end();
}
