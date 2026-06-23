#!/usr/bin/env node
/**
 * Dev helper: refills the test user's wallet to a fresh starter $100,000
 * (10,000,000 cents) — useful after burning through cases during development.
 *
 * Usage:
 *   node scripts/refill-wallet.mjs                  # defaults to ahmettalha
 *   node scripts/refill-wallet.mjs <username>
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = dirname(fileURLToPath(import.meta.url));
const envText = readFileSync(resolve(__dirname, '..', '.env.local'), 'utf8');
const env = Object.fromEntries(
  envText.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => {
    const i = l.indexOf('=');
    return [l.slice(0, i), l.slice(i + 1)];
  }),
);
const conn = env.DIRECT_URL ?? env.DATABASE_URL;
const username = process.argv[2] ?? 'ahmettalha';
const targetBalance = BigInt(process.env.TARGET_BALANCE ?? '10000000'); // $100k

const client = new pg.Client({ connectionString: conn, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  const u = await client.query('select id from users where username = $1', [username]);
  if (u.rowCount === 0) {
    console.error('user not found:', username);
    process.exit(1);
  }
  const userId = u.rows[0].id;
  const w = await client.query('select balance_cc from wallets where user_id = $1', [userId]);
  const current = BigInt(w.rows[0].balance_cc);
  const delta = targetBalance - current;
  if (delta === 0n) {
    console.log(`already at target ($${Number(current) / 100})`);
  } else {
    await client.query(
      `select public.wallet_apply($1::uuid, 'adjustment'::ledger_kind, $2::bigint, null, null, 'refill:' || gen_random_uuid()::text, '{"reason":"dev_refill"}'::jsonb)`,
      [userId, delta.toString()],
    );
    console.log(`adjusted by ${delta} → $${Number(targetBalance) / 100}`);
  }
} finally {
  await client.end();
}
