import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';
import {
  listActiveRaffles,
  getUserEntries,
  getDailyClaimStatus,
} from '@/lib/raffles';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const raffles = await listActiveRaffles();

    const { userId: clerkId } = await auth();
    if (!clerkId) {
      // Anonymous: just return raffles + null user state
      return NextResponse.json({ raffles, userEntries: {}, dailyClaim: null });
    }

    const user = await getOrCreateCurrentUser();
    const [entries, dailyClaim] = await Promise.all([
      getUserEntries(user.id, raffles.map((r) => r.id)),
      getDailyClaimStatus(user.id),
    ]);

    const userEntries: Record<string, { ticketCount: number; ccSpent: number }> = {};
    for (const [raffleId, entry] of entries) {
      userEntries[raffleId] = { ticketCount: entry.ticketCount, ccSpent: entry.ccSpent };
    }

    return NextResponse.json({ raffles, userEntries, dailyClaim });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'unknown' },
      { status: 500 },
    );
  }
}
