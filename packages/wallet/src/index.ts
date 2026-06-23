// CC (CrazyCoin) wallet logic — balance reads, transaction writes, idempotent ledger.
// All balance changes flow through the Supabase `wallet_apply` RPC (atomic + idempotent).
// Authoritative in Postgres; mirrored to game DOs as a read-through cache during a round.

import type { SupabaseClient } from '@supabase/supabase-js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type CC = bigint;

export type LedgerKind =
  | 'signup_bonus'
  | 'deposit'
  | 'withdraw'
  | 'bet_lock'
  | 'bet_settle_win'
  | 'bet_settle_loss'
  | 'bet_settle_refund'
  | 'skin_buy'
  | 'skin_sell'
  | 'reward'
  | 'adjustment';

export interface WalletApplyArgs {
  userId: string;
  kind: LedgerKind;
  deltaCc: bigint;
  refTable?: string;
  refId?: string;
  idempotencyKey?: string;
  metadata?: Record<string, unknown>;
}

export interface WalletApplyResult {
  balanceAfter: bigint;
  ledgerId: bigint;
  wasReplay: boolean;
}

export interface WalletInfo {
  balanceCc: bigint;
  lockedCc: bigint;
  lifetimeWager: bigint;
  lifetimeProfit: bigint;
}

export interface LedgerEntry {
  id: bigint;
  userId: string;
  kind: LedgerKind;
  deltaCc: bigint;
  balanceAfter: bigint;
  refTable: string | null;
  refId: string | null;
  idempotencyKey: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface WalletHistoryOpts {
  limit?: number;
  before?: Date;
}

export interface WalletService {
  getBalance(userId: string): Promise<WalletInfo>;
  apply(args: WalletApplyArgs): Promise<WalletApplyResult>;
  history(userId: string, opts?: WalletHistoryOpts): Promise<LedgerEntry[]>;
}

// ---------------------------------------------------------------------------
// Helpers — Postgres returns BIGINT as string over the wire. Always coerce.
// ---------------------------------------------------------------------------

function toBigInt(value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') return BigInt(value);
  if (typeof value === 'string') return BigInt(value);
  throw new Error(`wallet: cannot coerce to bigint: ${String(value)}`);
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createWalletService(supabaseAdmin: SupabaseClient): WalletService {
  return {
    async getBalance(userId) {
      const { data, error } = await supabaseAdmin
        .from('wallets')
        .select('balance_cc, locked_cc, lifetime_wager, lifetime_profit')
        .eq('user_id', userId)
        .maybeSingle();

      if (error) {
        throw new Error(`wallet.getBalance failed: ${error.message}`);
      }
      if (!data) {
        throw new Error(`wallet.getBalance: no wallet for user ${userId}`);
      }

      return {
        balanceCc: toBigInt(data.balance_cc),
        lockedCc: toBigInt(data.locked_cc),
        lifetimeWager: toBigInt(data.lifetime_wager),
        lifetimeProfit: toBigInt(data.lifetime_profit),
      };
    },

    async apply(args) {
      const { data, error } = await supabaseAdmin.rpc('wallet_apply', {
        p_user_id: args.userId,
        p_kind: args.kind,
        // Supabase JS doesn't serialize bigint; send as string, Postgres casts to bigint.
        p_delta_cc: args.deltaCc.toString(),
        p_ref_table: args.refTable ?? null,
        p_ref_id: args.refId ?? null,
        p_idempotency_key: args.idempotencyKey ?? null,
        p_metadata: args.metadata ?? {},
      });

      if (error) {
        throw new Error(`wallet.apply failed (${args.kind}, delta=${args.deltaCc}): ${error.message}`);
      }

      // RPC returns SETOF (single row); supabase-js gives us an array.
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) {
        throw new Error(`wallet.apply: empty response from wallet_apply RPC`);
      }

      return {
        balanceAfter: toBigInt(row.balance_after),
        ledgerId: toBigInt(row.ledger_id),
        wasReplay: Boolean(row.was_replay),
      };
    },

    async history(userId, opts = {}) {
      const limit = Math.min(Math.max(opts.limit ?? 50, 1), 500);

      let query = supabaseAdmin
        .from('ledger')
        .select('id, user_id, kind, delta_cc, balance_after, ref_table, ref_id, idempotency_key, metadata, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (opts.before) {
        query = query.lt('created_at', opts.before.toISOString());
      }

      const { data, error } = await query;
      if (error) {
        throw new Error(`wallet.history failed: ${error.message}`);
      }

      return (data ?? []).map((row): LedgerEntry => ({
        id: toBigInt(row.id),
        userId: row.user_id as string,
        kind: row.kind as LedgerKind,
        deltaCc: toBigInt(row.delta_cc),
        balanceAfter: toBigInt(row.balance_after),
        refTable: (row.ref_table as string | null) ?? null,
        refId: (row.ref_id as string | null) ?? null,
        idempotencyKey: (row.idempotency_key as string | null) ?? null,
        metadata: (row.metadata as Record<string, unknown>) ?? {},
        createdAt: new Date(row.created_at as string),
      }));
    },
  };
}
