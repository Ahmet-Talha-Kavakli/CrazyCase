import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@clerk/nextjs/server';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { WalletView } from './wallet-view';

export const metadata: Metadata = {
  title: 'Cüzdan · CrazyCase',
  description: 'Bakiyen, geçmişin ve para yatırma seçenekleri.',
};

export const dynamic = 'force-dynamic';

interface WalletSummary {
  balanceCC: string;
  lockedCC: string;
  lifetimeWager: string;
  lifetimeProfit: string;
}

export interface LedgerRow {
  id: string;
  kind: string;
  delta_cc: string;
  balance_after: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

async function loadWallet(userId: string): Promise<{ summary: WalletSummary; ledger: LedgerRow[] }> {
  const supabase = getSupabaseAdmin();
  const [walletRes, ledgerRes] = await Promise.all([
    supabase
      .from('wallets')
      .select('balance_cc, locked_cc, lifetime_wager, lifetime_profit')
      .eq('user_id', userId)
      .maybeSingle(),
    supabase
      .from('wallet_ledger')
      .select('id, kind, delta_cc, balance_after, metadata, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(60),
  ]);

  const w = walletRes.data;
  return {
    summary: {
      balanceCC: String(w?.balance_cc ?? '0'),
      lockedCC: String(w?.locked_cc ?? '0'),
      lifetimeWager: String(w?.lifetime_wager ?? '0'),
      lifetimeProfit: String(w?.lifetime_profit ?? '0'),
    },
    ledger: (ledgerRes.data ?? []) as LedgerRow[],
  };
}

export default async function WalletPage() {
  const { userId } = await auth();
  if (!userId) redirect('/sign-in?redirect_url=/wallet');

  const user = await getOrCreateCurrentUser();
  const { summary, ledger } = await loadWallet(user.id);

  return <WalletView summary={summary} ledger={ledger} />;
}
