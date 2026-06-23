#!/usr/bin/env node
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
const client = new pg.Client({ connectionString: conn, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  const r = await client.query(`
    select u.id, u.username, u.clerk_id, w.balance_cc, w.lifetime_wager,
      (select count(*) from case_drops cd where cd.user_id = u.id) as drops_count
    from users u
    left join wallets w on w.user_id = u.id
    order by u.created_at desc
    limit 20
  `);
  console.table(r.rows);
} finally {
  await client.end();
}
