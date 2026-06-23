import pg from 'pg';
import { readFileSync } from 'node:fs';
const env = readFileSync('.env.local','utf8');
for (const line of env.split('\n')) { const m=line.match(/^([A-Z0-9_]+)=(.*)$/); if(m) process.env[m[1]]??=m[2].replace(/^["']|["']$/g,''); }
const { Client } = pg;
const c = new Client({ connectionString: process.env.DIRECT_URL, ssl:{rejectUnauthorized:false} });
await c.connect();
const cols = await c.query(`select column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name='users' order by ordinal_position`);
console.log('USERS COLUMNS:'); console.table(cols.rows);
const cons = await c.query(`select conname, pg_get_constraintdef(oid) as def from pg_constraint where conrelid='public.users'::regclass`);
console.log('CONSTRAINTS:'); cons.rows.forEach(r=>console.log(' -',r.conname,'::',r.def));
const cnt = await c.query('select count(*)::int n from public.users'); console.log('user count:', cnt.rows[0].n);
await c.end();
