import 'server-only';
import { auth, currentUser } from '@clerk/nextjs/server';
import { getSupabaseAdmin } from '../supabase-admin';

export interface CurrentUser {
  id: string;        // public.users.id (uuid)
  clerkId: string;
  username: string;
}

/**
 * Resolves the current Clerk session to our `public.users` row.
 *
 * If the row is missing (webhook lag during the first second after sign-up),
 * we insert it defensively here so the rest of the request can proceed.
 * The DB trigger `users_bootstrap` will create the wallet + 10k starter.
 *
 * Throws if no Clerk session is present — callers should gate on auth() first
 * if they want to support anonymous traffic.
 */
export async function getOrCreateCurrentUser(): Promise<CurrentUser> {
  const { userId: clerkId } = await auth();
  if (!clerkId) {
    throw new Error('getOrCreateCurrentUser: no Clerk session');
  }

  const supabase = getSupabaseAdmin();

  // Fast path: row already exists.
  const { data: existing, error: selectError } = await supabase
    .from('users')
    .select('id, clerk_id, username')
    .eq('clerk_id', clerkId)
    .maybeSingle();

  if (selectError) {
    throw new Error(`getOrCreateCurrentUser: select failed: ${selectError.message}`);
  }

  if (existing) {
    return {
      id: existing.id as string,
      clerkId: existing.clerk_id as string,
      username: existing.username as string,
    };
  }

  // Slow path: webhook hasn't fired yet. Pull profile from Clerk and insert.
  const clerkUser = await currentUser();
  if (!clerkUser) {
    throw new Error(`getOrCreateCurrentUser: Clerk session ${clerkId} has no user profile`);
  }

  const email =
    clerkUser.primaryEmailAddress?.emailAddress ??
    clerkUser.emailAddresses[0]?.emailAddress ??
    null;

  const username = deriveUsername({
    username: clerkUser.username,
    email,
    clerkId,
  });

  const avatarUrl = clerkUser.imageUrl ?? null;

  const { data: inserted, error: insertError } = await supabase
    .from('users')
    .insert({
      clerk_id: clerkId,
      email,
      username,
      avatar_url: avatarUrl,
    })
    .select('id, clerk_id, username')
    .single();

  if (insertError) {
    // Race condition: webhook arrived between our select and insert. Re-read.
    if (insertError.code === '23505') {
      const { data: raced, error: reselectError } = await supabase
        .from('users')
        .select('id, clerk_id, username')
        .eq('clerk_id', clerkId)
        .single();
      if (reselectError || !raced) {
        throw new Error(
          `getOrCreateCurrentUser: race recovery failed: ${reselectError?.message ?? 'no row'}`,
        );
      }
      return {
        id: raced.id as string,
        clerkId: raced.clerk_id as string,
        username: raced.username as string,
      };
    }
    throw new Error(`getOrCreateCurrentUser: insert failed: ${insertError.message}`);
  }

  return {
    id: inserted.id as string,
    clerkId: inserted.clerk_id as string,
    username: inserted.username as string,
  };
}

interface DeriveUsernameArgs {
  username: string | null;
  email: string | null;
  clerkId: string;
}

export function deriveUsername({ username, email, clerkId }: DeriveUsernameArgs): string {
  if (username && username.trim().length > 0) return username.trim();
  if (email) {
    const prefix = email.split('@')[0]?.trim();
    if (prefix && prefix.length > 0) return prefix;
  }
  // Final fallback: stable short id from clerk id (so duplicate signups don't collide).
  const tail = clerkId.replace(/[^a-zA-Z0-9]/g, '').slice(-6) || 'anon';
  return `Player${tail}`;
}
