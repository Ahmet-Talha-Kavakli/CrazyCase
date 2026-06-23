import pg from 'pg';
import { readFileSync } from 'node:fs';
const env = readFileSync('.env.local','utf8');
for (const line of env.split('\n')) { const m=line.match(/^([A-Z0-9_]+)=(.*)$/); if(m) process.env[m[1]]??=m[2].replace(/^["']|["']$/g,''); }
const { Client } = pg;
const c = new Client({ connectionString: process.env.DIRECT_URL, ssl:{rejectUnauthorized:false} });
await c.connect();
const u = await c.query('select id, clerk_id, username, email, created_at from public.users order by created_at');
console.log(JSON.stringify(u.rows,null,2));
const w = await c.query('select user_id, balance_cc::text, locked_cc::text from public.wallets');
console.log('WALLETS:', JSON.stringify(w.rows,null,2));
await c.end();
