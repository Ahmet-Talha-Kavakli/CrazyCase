import pg from 'pg';
import { readFileSync } from 'node:fs';
const env = readFileSync('.env.local','utf8');
for (const line of env.split('\n')) { const m=line.match(/^([A-Z0-9_]+)=(.*)$/); if(m) process.env[m[1]]??=m[2].replace(/^["']|["']$/g,''); }
const { Client } = pg;
const c = new Client({ connectionString: process.env.DIRECT_URL, ssl:{rejectUnauthorized:false} });
await c.connect();

const REAL_CLERK = 'user_3EucEOyVK36cjDzJsoNSDBZJ8ZH';
const TARGET_CC  = 10_000_000n;     // $100,000
const USERNAME   = 'admin';
const EMAIL      = 'carreinaofficial@gmail.com';

try {
  await c.query('begin');

  // 0) remove the placeholder admin user (cascades wallet+ledger). Frees username/email 'admin'.
  const del = await c.query("delete from public.users where clerk_id='admin_local_seed' returning id");
  console.log('placeholder deleted rows:', del.rowCount);

  // 1) ensure REAL clerk user exists (bypass broken bootstrap trigger)
  let r = await c.query('select id from public.users where clerk_id=$1', [REAL_CLERK]);
  let userId, created=false;
  if (r.rowCount) {
    userId = r.rows[0].id;
    // make sure username is what we want
    await c.query('update public.users set username=$2, email=$3 where id=$1', [userId, USERNAME, EMAIL]);
  } else {
    await c.query('alter table public.users disable trigger users_bootstrap');
    try {
      const ins = await c.query(
        'insert into public.users (clerk_id, email, username) values ($1,$2,$3) returning id',
        [REAL_CLERK, EMAIL, USERNAME]
      );
      userId = ins.rows[0].id; created = true;
    } finally {
      await c.query('alter table public.users enable trigger users_bootstrap');
    }
    await c.query('insert into public.wallets (user_id, balance_cc) values ($1, 0)', [userId]);
  }
  console.log(created ? 'CREATED real user' : 'FOUND real user', userId);

  // 2) top up REAL user to exactly $100,000
  const wb = await c.query('select balance_cc::text from public.wallets where user_id=$1', [userId]);
  const cur = BigInt(wb.rows[0].balance_cc);
  const delta = TARGET_CC - cur;
  if (delta !== 0n) {
    const ap = await c.query(
      "select * from public.wallet_apply($1,'adjustment'::public.ledger_kind,$2::bigint,null,null,$3,$4::jsonb)",
      [userId, delta.toString(), 'real-admin-100k', JSON.stringify({ reason:'seed real Clerk account to $100,000' })]
    );
    console.log('wallet_apply:', JSON.stringify(ap.rows[0]));
  } else console.log('already at target');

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
