import pg from 'pg';
import { readFileSync } from 'node:fs';
const env = readFileSync('.env.local','utf8');
for (const line of env.split('\n')) { const m=line.match(/^([A-Z0-9_]+)=(.*)$/); if(m) process.env[m[1]]??=m[2].replace(/^["']|["']$/g,''); }
const { Client } = pg;
const c = new Client({ connectionString: process.env.DIRECT_URL, ssl:{rejectUnauthorized:false} });
await c.connect();

async function step(label, sql, params=[]) {
  try { const r = await c.query(sql, params); console.log('OK   ', label, '->', JSON.stringify(r.rows)); return r; }
  catch(e){ console.log('FAIL ', label, '::', e.message); throw e; }
}

const CLERK_ID='admin_local_seed';
try {
  await step('begin','begin');
  await step('select existing','select id from public.users where clerk_id=$1',[CLERK_ID]);
  await step('insert user','insert into public.users (clerk_id, email, username) values ($1,$2,$3) returning id',
    [CLERK_ID,'admin@crazycase.local','admin']);
} catch(e){
  await c.query('rollback');
} finally { await c.end(); }
