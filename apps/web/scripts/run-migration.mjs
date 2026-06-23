#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, '..', '.env.local');
const envText = readFileSync(envPath, 'utf8');
const env = Object.fromEntries(
  envText
    .split('\n')
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const idx = line.indexOf('=');
      return [line.slice(0, idx), line.slice(idx + 1)];
    }),
);

const sqlFile = process.argv[2];
if (!sqlFile) {
  console.error('Usage: node run-migration.mjs <path-to-sql-file>');
  process.exit(1);
}
const sql = readFileSync(resolve(process.cwd(), sqlFile), 'utf8');

const conn = env.DIRECT_URL ?? env.DATABASE_URL;
if (!conn) {
  console.error('No DATABASE_URL/DIRECT_URL in .env.local');
  process.exit(1);
}

const client = new pg.Client({
  connectionString: conn,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
console.log('connected');
try {
  await client.query(sql);
  console.log('migration applied:', sqlFile);
} catch (err) {
  console.error('migration error:', err.message);
  process.exit(1);
} finally {
  await client.end();
}
