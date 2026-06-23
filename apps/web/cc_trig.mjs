import pg from 'pg';
import { readFileSync } from 'node:fs';
const env = readFileSync('.env.local','utf8');
for (const line of env.split('\n')) { const m=line.match(/^([A-Z0-9_]+)=(.*)$/); if(m) process.env[m[1]]??=m[2].replace(/^["']|["']$/g,''); }
const { Client } = pg;
const c = new Client({ connectionString: process.env.DIRECT_URL, ssl:{rejectUnauthorized:false} });
await c.connect();
const t = await c.query(`select tgname, p.proname, pg_get_functiondef(p.oid) def
  from pg_trigger tg join pg_proc p on p.oid=tg.tgfoid
  where tg.tgrelid='public.users'::regclass and not tg.tgisinternal`);
for (const r of t.rows){ console.log('=== TRIGGER',r.tgname,'->',r.proname,'==='); console.log(r.def); }
console.log('\n=== LEDGER constraints/indexes ===');
const idx = await c.query(`select indexname, indexdef from pg_indexes where schemaname='public' and tablename='ledger'`);
idx.rows.forEach(r=>console.log(' -',r.indexname,'::',r.indexdef));
await c.end();
