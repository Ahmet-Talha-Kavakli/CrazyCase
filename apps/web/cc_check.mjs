import pg from 'pg';
import { readFileSync } from 'node:fs';
const env = readFileSync('.env.local','utf8');
for (const line of env.split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g,'');
}
const CLERK = 'user_3EucEOyVK36cjDzJsoNSDBZJ8ZH';
const { Client } = pg;
const c = new Client({ connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL, ssl:{ rejectUnauthorized:false } });
await c.connect();
const u = await c.query('select id, clerk_id, created_at from public.users where clerk_id=$1',[CLERK]);
console.log('USER rows:', u.rowCount, JSON.stringify(u.rows));
if (u.rowCount) {
  const w = await c.query('select user_id, balance_cc::text, locked_cc::text from public.wallets where user_id=$1',[u.rows[0].id]);
  console.log('WALLET:', JSON.stringify(w.rows));
}
await c.end();
