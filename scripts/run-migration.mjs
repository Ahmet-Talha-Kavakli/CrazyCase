#!/usr/bin/env node
// One-shot migration runner: reads DIRECT_URL from apps/web/.env.local,
// runs the SQL file given on argv[2], reports rows affected.

import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pg = require('/Users/aysegulcadircioglu/Desktop/CrazyCase/node_modules/.pnpm/pg@8.21.0/node_modules/pg');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function loadEnv() {
  const envPath = path.join(ROOT, 'apps/web/.env.local');
  if (!existsSync(envPath)) {
    console.error(`Missing ${envPath}`);
    process.exit(1);
  }
  const text = readFileSync(envPath, 'utf8');
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 0) continue;
    const k = line.slice(0, i).trim();
    const v = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[k]) process.env[k] = v;
  }
}

loadEnv();

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error('DIRECT_URL or DATABASE_URL not set in .env.local');
  process.exit(1);
}

const sqlFile = process.argv[2];
if (!sqlFile) {
  console.error('Usage: node scripts/run-migration.mjs <path-to-sql>');
  process.exit(1);
}

const sqlPath = path.isAbsolute(sqlFile) ? sqlFile : path.join(ROOT, sqlFile);
if (!existsSync(sqlPath)) {
  console.error(`SQL file not found: ${sqlPath}`);
  process.exit(1);
}

const sql = readFileSync(sqlPath, 'utf8');
console.log(`Running: ${path.relative(ROOT, sqlPath)} (${sql.length} bytes)`);
console.log(`Target:  ${url.replace(/:\/\/[^:]+:[^@]+@/, '://***:***@')}`);

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });

try {
  await client.connect();
  console.log('Connected. Executing…');
  const t0 = Date.now();
  const result = await client.query(sql);
  const ms = Date.now() - t0;
  const results = Array.isArray(result) ? result : [result];
  console.log(`\nDone in ${ms}ms — ${results.length} statements executed`);
  results.forEach((r, i) => {
    console.log(`\n  [${i + 1}] ${r.command ?? '?'} — rowCount=${r.rowCount ?? 0}`);
    if (r.command === 'SELECT' && Array.isArray(r.rows) && r.rows.length > 0) {
      for (const row of r.rows) {
        console.log(`       ${JSON.stringify(row)}`);
      }
    }
  });
} catch (err) {
  console.error('\nMIGRATION FAILED:');
  console.error(`  ${err.code ?? ''} ${err.message}`);
  if (err.position) console.error(`  position: ${err.position}`);
  if (err.detail) console.error(`  detail: ${err.detail}`);
  if (err.hint) console.error(`  hint: ${err.hint}`);
  process.exit(1);
} finally {
  await client.end();
}
