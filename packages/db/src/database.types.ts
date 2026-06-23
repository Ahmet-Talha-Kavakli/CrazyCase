/**
 * CrazyCase database types — manually maintained until `supabase gen types`
 * works (requires SUPABASE_ACCESS_TOKEN or local Docker stack).
 *
 * To refresh: run `supabase gen types typescript --project-id fsidchgeecofuhzqzuxv`
 * after logging in with `supabase login`.
 */

export type SkinRarity =
  | 'consumer'
  | 'industrial'
  | 'milspec'
  | 'restricted'
  | 'classified'
  | 'covert'
  | 'contraband'
  | 'extraordinary';

export type SkinCategory =
  | 'pistol'
  | 'smg'
  | 'rifle'
  | 'sniper'
  | 'shotgun'
  | 'machinegun'
  | 'knife'
  | 'gloves'
  | 'sticker'
  | 'agent'
  | 'graffiti'
  | 'patch'
  | 'music_kit'
  | 'case'
  | 'capsule'
  | 'other';

export type InventoryStatus =
  | 'available'
  | 'locked'
  | 'pending_withdraw'
  | 'withdrawn'
  | 'sold'
  | 'lost_in_bet';

export type InventorySource =
  | 'case_open'
  | 'shop_buy'
  | 'game_win'
  | 'trade_up'
  | 'contract'
  | 'upgrade'
  | 'admin_grant'
  | 'starter_pack';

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

export type GameKind =
  | 'crash'
  | 'crash_plus'
  | 'crash_battle'
  | 'lava'
  | 'roulette'
  | 'coinflip'
  | 'mines'
  | 'dice'
  | 'tower'
  | 'plinko'
  | 'wheel'
  | 'slot'
  | 'bingo'
  | 'jackpot'
  | 'case_opening'
  | 'case_battles'
  | 'sniper_battles'
  | 'upgrader'
  | 'contracts';

export type BetMode = 'cc' | 'skin';
export type BetStatus = 'placed' | 'cashed_out' | 'lost' | 'refunded';

export interface UserRow {
  id: string;
  clerk_id: string;
  email: string | null;
  username: string;
  avatar_url: string | null;
  level: number;
  xp: number;
  steam_id_64: string | null;
  steam_trade_url: string | null;
  is_banned: boolean;
  created_at: string;
  updated_at: string;
}

export interface WalletRow {
  user_id: string;
  balance_cc: number;
  locked_cc: number;
  lifetime_wager: number;
  lifetime_profit: number;
  updated_at: string;
}

export interface SkinRow {
  id: string;
  external_id: string;
  name: string;
  weapon: string | null;
  finish: string | null;
  category: SkinCategory;
  rarity: SkinRarity;
  is_stattrak: boolean;
  is_souvenir: boolean;
  price_cc: number;
  image_url: string | null;
  icon_url: string | null;
  collection: string | null;
  description: string | null;
  is_tradable: boolean;
  is_active: boolean;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface UserInventoryRow {
  id: string;
  user_id: string;
  skin_id: string;
  acquired_price_cc: number;
  current_value_cc: number;
  source: InventorySource;
  source_ref: string | null;
  status: InventoryStatus;
  acquired_at: string;
  consumed_at: string | null;
  metadata: Record<string, unknown>;
}

export interface InventoryLockRow {
  id: string;
  bet_id: string;
  inventory_id: string;
  user_id: string;
  locked_value_cc: number;
  created_at: string;
  released_at: string | null;
  release_kind: string | null;
}

export interface HouseStockRow {
  id: string;
  skin_id: string;
  current_value_cc: number;
  source: string;
  source_ref: string | null;
  is_available: boolean;
  created_at: string;
  consumed_at: string | null;
}

export interface GameRoundRow {
  id: string;
  game: GameKind;
  round_number: number;
  server_seed_hash: string;
  server_seed: string | null;
  client_seed: string | null;
  nonce: number;
  result: Record<string, unknown>;
  started_at: string;
  ended_at: string | null;
  created_at: string;
}

export interface GameBetRow {
  id: string;
  round_id: string;
  user_id: string;
  game: GameKind;
  mode: BetMode;
  stake_cc: number;
  payout_cc: number;
  multiplier: number | null;
  status: BetStatus;
  auto_cashout: number | null;
  payload: Record<string, unknown>;
  placed_at: string;
  settled_at: string | null;
}

export interface LedgerRow {
  id: number;
  user_id: string;
  kind: LedgerKind;
  delta_cc: number;
  balance_after: number;
  ref_table: string | null;
  ref_id: string | null;
  idempotency_key: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export type Database = {
  public: {
    Tables: {
      users: { Row: UserRow; Insert: Partial<UserRow> & Pick<UserRow, 'clerk_id' | 'username'>; Update: Partial<UserRow> };
      wallets: { Row: WalletRow; Insert: Partial<WalletRow> & Pick<WalletRow, 'user_id'>; Update: Partial<WalletRow> };
      skins: { Row: SkinRow; Insert: Omit<SkinRow, 'id' | 'created_at' | 'updated_at'>; Update: Partial<SkinRow> };
      user_inventory: { Row: UserInventoryRow; Insert: Omit<UserInventoryRow, 'id' | 'acquired_at'>; Update: Partial<UserInventoryRow> };
      inventory_locks: { Row: InventoryLockRow; Insert: Omit<InventoryLockRow, 'id' | 'created_at'>; Update: Partial<InventoryLockRow> };
      house_stock: { Row: HouseStockRow; Insert: Omit<HouseStockRow, 'id' | 'created_at'>; Update: Partial<HouseStockRow> };
      game_rounds: { Row: GameRoundRow; Insert: Omit<GameRoundRow, 'id' | 'created_at'>; Update: Partial<GameRoundRow> };
      game_bets: { Row: GameBetRow; Insert: Omit<GameBetRow, 'id' | 'placed_at'>; Update: Partial<GameBetRow> };
      ledger: { Row: LedgerRow; Insert: Omit<LedgerRow, 'id' | 'created_at'>; Update: Partial<LedgerRow> };
    };
    Views: Record<string, never>;
    Functions: {
      wallet_apply: {
        Args: {
          p_user_id: string;
          p_kind: LedgerKind;
          p_delta_cc: number;
          p_ref_table?: string | null;
          p_ref_id?: string | null;
          p_idempotency_key?: string | null;
          p_metadata?: Record<string, unknown>;
        };
        Returns: Array<{ balance_after: number; ledger_id: number; was_replay: boolean }>;
      };
      lock_skins_for_bet: {
        Args: { p_user_id: string; p_bet_id: string; p_inventory_ids: string[] };
        Returns: Array<{ total_locked_cc: number; locked_count: number }>;
      };
      settle_skin_bet_win: {
        Args: { p_bet_id: string; p_user_id: string; p_payout_cc: number; p_multiplier: number };
        Returns: Array<{
          skins_returned: number;
          skins_awarded: number;
          cc_residual: number;
          awarded_skin_ids: string[];
        }>;
      };
      settle_skin_bet_loss: {
        Args: { p_bet_id: string };
        Returns: Array<{ skins_lost: number; total_value_cc: number }>;
      };
    };
    Enums: {
      skin_rarity: SkinRarity;
      skin_category: SkinCategory;
      inventory_status: InventoryStatus;
      inventory_source: InventorySource;
      ledger_kind: LedgerKind;
      game_kind: GameKind;
      bet_mode: BetMode;
      bet_status: BetStatus;
    };
  };
};
