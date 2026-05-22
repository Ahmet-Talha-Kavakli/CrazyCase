import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types.js';

export type Db = SupabaseClient<Database>;

export interface DbConfig {
  url: string;
  anonKey: string;
}

export function createDbClient(config: DbConfig): Db {
  return createClient<Database>(config.url, config.anonKey, {
    auth: { persistSession: false },
  });
}

export function createServiceClient(config: { url: string; serviceKey: string }): Db {
  return createClient<Database>(config.url, config.serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
