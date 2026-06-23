import pg from 'pg';
import { readFileSync } from 'node:fs';
const env = readFileSync('.env.local','utf8');
for (const line of env.split('\n')) { const m=line.match(/^([A-Z0-9_]+)=(.*)$/); if(m) process.env[m[1]]??=m[2].replace(/^["']|["']$/g,''); }
const { Client } = pg;
const c = new Client({ connectionString: process.env.DIRECT_URL, ssl:{rejectUnauthorized:false} });
await c.connect();
const cons = await c.query(`select conname, pg_get_constraintdef(oid) d from pg_constraint where conrelid='public.wallets'::regclass`);
cons.rows.forEach(r=>console.log(r.conname,'::',r.d));
// did the previous failed run leave an orphan admin user? (rolled back, so should be none)
const u = await c.query("select id, clerk_id from public.users where clerk_id='admin_local_seed'");
console.log('admin_local_seed rows:', u.rowCount);
await c.end();
