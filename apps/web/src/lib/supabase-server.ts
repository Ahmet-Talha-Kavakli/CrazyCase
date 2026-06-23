import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// User-scoped Supabase client (anon key). Once we wire the Clerk -> Supabase JWT
// template, pass that token here so RLS applies under the user's identity.
// For now this is a bare anon client — use getSupabaseAdmin() for any write path.

export function getSupabaseAnon(accessToken?: string): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url) throw new Error('NEXT_PUBLIC_SUPABASE_URL is not set');
  if (!anonKey) throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY is not set');

  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: accessToken
      ? { headers: { Authorization: `Bearer ${accessToken}` } }
      : undefined,
  });
}
