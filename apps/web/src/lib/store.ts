'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { SkinItem } from '@crazycase/core';

export interface InventoryItem {
  instanceId: string;
  skin: SkinItem;
  acquiredAt: number;
  source: 'case-opening' | 'starter-gift' | 'trade';
  caseId?: string;
}

export interface HistoryEntry {
  roundId: string;
  gameType: string;
  caseId?: string;
  caseName?: string;
  wonSkinName: string;
  wonSkinRarity: string;
  wonSkinPriceCC: string;
  costCC: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  endedAt: number;
}

interface WalletState {
  balanceCC: string;
  inventory: InventoryItem[];
  history: HistoryEntry[];
  initialised: boolean;

  initialiseIfNeeded: () => void;
  debit: (amount: bigint) => boolean;
  credit: (amount: bigint) => void;
  addInventoryItem: (item: InventoryItem) => void;
  sellInventoryItem: (instanceId: string) => bigint | null;
  recordHistory: (entry: HistoryEntry) => void;
  reset: () => void;
}

const STARTER_BALANCE_CC = 1_000_000n;

function uuid(): string {
  return (
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

export const useWallet = create<WalletState>()(
  persist(
    (set, get) => ({
      balanceCC: '0',
      inventory: [],
      history: [],
      initialised: false,

      initialiseIfNeeded: () => {
        if (get().initialised) return;
        set({
          balanceCC: STARTER_BALANCE_CC.toString(),
          inventory: [],
          history: [],
          initialised: true,
        });
      },

      debit: (amount) => {
        const current = BigInt(get().balanceCC);
        if (current < amount) return false;
        set({ balanceCC: (current - amount).toString() });
        return true;
      },

      credit: (amount) => {
        const current = BigInt(get().balanceCC);
        set({ balanceCC: (current + amount).toString() });
      },

      addInventoryItem: (item) => {
        set((state) => ({ inventory: [item, ...state.inventory] }));
      },

      sellInventoryItem: (instanceId) => {
        const item = get().inventory.find((i) => i.instanceId === instanceId);
        if (!item) return null;
        const price = item.skin.priceCC;
        set((state) => ({
          inventory: state.inventory.filter((i) => i.instanceId !== instanceId),
          balanceCC: (BigInt(state.balanceCC) + price).toString(),
        }));
        return price;
      },

      recordHistory: (entry) => {
        set((state) => ({ history: [entry, ...state.history].slice(0, 200) }));
      },

      reset: () => {
        set({
          balanceCC: STARTER_BALANCE_CC.toString(),
          inventory: [],
          history: [],
          initialised: true,
        });
      },
    }),
    {
      name: 'crazycase.wallet.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);

export function createInventoryItem(
  skin: SkinItem,
  source: InventoryItem['source'],
  caseId?: string,
): InventoryItem {
  return {
    instanceId: uuid(),
    skin,
    acquiredAt: Date.now(),
    source,
    ...(caseId !== undefined ? { caseId } : {}),
  };
}
