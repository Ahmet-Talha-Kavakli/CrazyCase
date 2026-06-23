import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { Webhook } from 'svix';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { deriveUsername } from '@/lib/auth/current-user';

// Clerk webhook handler. Verifies Svix signature, then mirrors Clerk users into
// our `public.users` table. The DB trigger `users_bootstrap` auto-creates the
// wallet + 10k CC signup bonus on insert — we never touch balances here.
//
// Configure the endpoint in Clerk Dashboard -> Webhooks pointing at:
//   https://<deployment>/api/webhooks/clerk
// then copy the signing secret into CLERK_WEBHOOK_SECRET.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface ClerkEmail {
  id: string;
  email_address: string;
}

interface ClerkUserData {
  id: string;
  username: string | null;
  email_addresses: ClerkEmail[];
  primary_email_address_id: string | null;
  image_url: string | null;
}

interface ClerkDeletedData {
  id: string;
  deleted?: boolean;
}

type ClerkEvent =
  | { type: 'user.created'; data: ClerkUserData }
  | { type: 'user.updated'; data: ClerkUserData }
  | { type: 'user.deleted'; data: ClerkDeletedData }
  | { type: string; data: unknown };

function primaryEmail(data: ClerkUserData): string | null {
  if (data.primary_email_address_id) {
    const found = data.email_addresses.find((e) => e.id === data.primary_email_address_id);
    if (found) return found.email_address;
  }
  return data.email_addresses[0]?.email_address ?? null;
}

export async function POST(req: Request): Promise<Response> {
  const secret = process.env.CLERK_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json({ error: 'CLERK_WEBHOOK_SECRET not configured' }, { status: 500 });
  }

  const hdrs = await headers();
  const svixId = hdrs.get('svix-id');
  const svixTimestamp = hdrs.get('svix-timestamp');
  const svixSignature = hdrs.get('svix-signature');

  if (!svixId || !svixTimestamp || !svixSignature) {
    return NextResponse.json({ error: 'Missing Svix headers' }, { status: 400 });
  }

  const payload = await req.text();

  let event: ClerkEvent;
  try {
    const wh = new Webhook(secret);
    event = wh.verify(payload, {
      'svix-id': svixId,
      'svix-timestamp': svixTimestamp,
      'svix-signature': svixSignature,
    }) as ClerkEvent;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown';
    return NextResponse.json({ error: `Signature verification failed: ${msg}` }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();

  switch (event.type) {
    case 'user.created': {
      const data = event.data as ClerkUserData;
      const email = primaryEmail(data);
      const username = deriveUsername({
        username: data.username,
        email,
        clerkId: data.id,
      });

      // Upsert on clerk_id so re-delivered webhooks don't blow up.
      const { error } = await supabase
        .from('users')
        .upsert(
          {
            clerk_id: data.id,
            email,
            username,
            avatar_url: data.image_url,
          },
          { onConflict: 'clerk_id' },
        );

      if (error) {
        // Username collision is the only realistic foot-gun (citext + unique).
        // Retry once with a disambiguated username.
        if (error.code === '23505') {
          const tail = data.id.replace(/[^a-zA-Z0-9]/g, '').slice(-6) || 'x';
          const retry = await supabase.from('users').upsert(
            {
              clerk_id: data.id,
              email,
              username: `${username}-${tail}`,
              avatar_url: data.image_url,
            },
            { onConflict: 'clerk_id' },
          );
          if (retry.error) {
            return NextResponse.json(
              { error: `user.created retry failed: ${retry.error.message}` },
              { status: 500 },
            );
          }
          break;
        }
        return NextResponse.json(
          { error: `user.created failed: ${error.message}` },
          { status: 500 },
        );
      }
      break;
    }

    case 'user.updated': {
      const data = event.data as ClerkUserData;
      const email = primaryEmail(data);
      const username = deriveUsername({
        username: data.username,
        email,
        clerkId: data.id,
      });

      const { error } = await supabase
        .from('users')
        .update({
          email,
          username,
          avatar_url: data.image_url,
        })
        .eq('clerk_id', data.id);

      if (error) {
        return NextResponse.json(
          { error: `user.updated failed: ${error.message}` },
          { status: 500 },
        );
      }
      break;
    }

    case 'user.deleted': {
      const data = event.data as ClerkDeletedData;
      // Soft delete — keep ledger history intact.
      const { error } = await supabase
        .from('users')
        .update({ is_banned: true })
        .eq('clerk_id', data.id);

      if (error) {
        return NextResponse.json(
          { error: `user.deleted failed: ${error.message}` },
          { status: 500 },
        );
      }
      break;
    }

    default:
      // Other event types (session.*, organization.*, etc) — ack without action.
      break;
  }

  return NextResponse.json({ ok: true });
}
