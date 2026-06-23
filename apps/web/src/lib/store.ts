'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { SkinItem } from '@crazycase/core';

export interface InventoryItem {
  instanceId: string;
  skin: SkinItem;
  acquiredAt: number;
  source: 'case-opening' | 'starter-gift' | 'trade' | 'upgrader' | 'contract';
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
  setBalance: (balanceCC: bigint) => void;
  setInventory: (items: InventoryItem[]) => void;
  debit: (amount: bigint) => boolean;
  credit: (amount: bigint) => void;
  addInventoryItem: (item: InventoryItem) => void;
  sellInventoryItem: (instanceId: string) => bigint | null;
  recordHistory: (entry: HistoryEntry) => void;
  reset: () => void;
}

const STARTER_BALANCE_CC = 100_000_000n; // $1,000,000.00 — test bakiye

interface StarterDef {
  weapon: string;
  name: string;
  rarity: 'milspec' | 'restricted' | 'classified' | 'covert';
  exterior: 'FT' | 'MW' | 'FN' | 'BS' | 'WW';
  priceCC: bigint;
  imageUrl: string;
  statTrak?: boolean;
}

// Bymykel/CSGO-API'den çekilmiş gerçek Steam CDN görsel URL'leri.
// V1 starter envanteri — kullanıcı kayıt olduğunda bunlar düşer (mock).
// Production'da inventory tablosundan gelecek.
const STARTER_SKINS: StarterDef[] = [
  {
    weapon: '★ Karambit', name: 'Doppler', rarity: 'covert', exterior: 'FN', priceCC: 324_000n,
    imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyL6kJ_m-B1Q7uCvZaZkNM-SA1iSze91u_FsTju_qhAmoT-Jn4bjJC_4Ml93UtZuRLQPsBawkNfiMbnl5AKMiopCnin7iCJBv31j4rkBBKEg-6zUjV3GY6p9v8dpLWT3Fg/360fx360f',
  },
  {
    weapon: 'AWP', name: 'Hyper Beast', rarity: 'covert', exterior: 'FT', priceCC: 158_000n,
    imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyLwiYbf_jdk7uW-V6x0MPWBMWWVwP1ij-1gSCGn20pxtm_WzNuoeHKeaFAnCZUiTe5bt0HqxofmZOrm5Q2IjoMQzS_5iShXrnE8NzWs__c/360fx360f',
  },
  {
    weapon: 'AK-47', name: 'Redline', rarity: 'classified', exterior: 'FT', priceCC: 82_000n,
    imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyLwlcK3wiFO0POlPPNSI_-RHGavzedxuPUnFniykEtzsWWBzoyuIiifaAchDZUjTOZe4RC_w4buM-6z7wzbgokUyzK-0H08hRGDMA/360fx360f',
  },
  {
    weapon: 'M4A4', name: 'Asiimov', rarity: 'classified', exterior: 'WW', priceCC: 74_000n,
    imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyL8ypexwiFO0P_6V6V-Kf2cGFidxOp_pewnTii3w0x_tmTRnt2qdHyWaFAjA5UlQOYI5BO5k9bhZunm41OI34NDnjK-0H3pAWw_Rw/360fx360f',
  },
  {
    weapon: 'M4A1-S', name: 'Hyper Beast', rarity: 'classified', exterior: 'MW', priceCC: 32_000n, statTrak: true,
    imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyL8ypexwjFS4_ega6F_H_OGMWrEwL9JuPh5SjuMlxgmoCm6lob-KT-JbwF1WZEjR-YJskK9k9XiYePltAeNjYlAxSn5j34dvCZstb4LB6Ut-7qX0V8Xkv5_2A/360fx360f',
  },
  {
    weapon: 'USP-S', name: 'Cortex', rarity: 'restricted', exterior: 'FN', priceCC: 18_200n,
    imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyLkjYbf7itX6vytbbZSI-WsG3SA_u1jpN5lRi67gVNz4G7Qm938cS_Da1AhXpB1EeVb4xm4mtDjN7vj4A3b2NpGyCr52i4Y8G81tMzdoYZ7/360fx360f',
  },
  {
    weapon: 'Glock-18', name: 'Water Elemental', rarity: 'restricted', exterior: 'FT', priceCC: 9_400n,
    imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyL2kpnj9h1Y-s2pZKtuK72fB3aFxP11te99cCW6khUz_TjVyompc3-QOFR2DJQkFOMJtBbqk9LlY-7n5QLZjtkTxCWqhixPv311o7FVIf8eASQ/360fx360f',
  },
  {
    weapon: 'P250', name: 'Sand Dune', rarity: 'milspec', exterior: 'FN', priceCC: 4_200n,
    imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyLkjcunyitcgsa9P_RWMOmFGTGFw_p7uOgxFXi6lhMlsmnXxoirJiifZQRwUMVoQfBJ41GzkdblYr_n5QLZjt8R3yWqhixPaezT8nUEXdQ/360fx360f',
  },
];

function buildStarterInventory(): InventoryItem[] {
  const now = Date.now();
  // Hand out 15 starter skins (the 8 unique defs are repeated so the new
  // player has plenty of inventory to play with — duplicates are common in
  // CS skin trading anyway).
  const TARGET = 15;
  return Array.from({ length: TARGET }, (_, i) => {
    const s = STARTER_SKINS[i % STARTER_SKINS.length]!;
    return {
      instanceId: `starter-${i}-${now}`,
      skin: {
        id: `starter-${i}`,
        name: s.name,
        weapon: s.weapon,
        exterior: s.exterior,
        rarity: s.rarity,
        priceCC: s.priceCC,
        imageUrl: s.imageUrl,
        ...(s.statTrak ? { statTrak: true } : {}),
      } as SkinItem,
      acquiredAt: now - i * 60_000,
      source: 'starter-gift' as const,
    };
  });
}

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
          inventory: buildStarterInventory(),
          history: [],
          initialised: true,
        });
      },

      setBalance: (balanceCC) => {
        set({ balanceCC: balanceCC.toString() });
      },

      setInventory: (items) => {
        set({ inventory: items });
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
      name: 'crazycase.wallet.v4',
      // BigInt persist: serialise as { __bigint: "123" }
      storage: createJSONStorage(() => localStorage, {
        replacer: (_k, v) =>
          typeof v === 'bigint' ? { __bigint: v.toString() } : v,
        reviver: (_k, v) => {
          if (v !== null && typeof v === 'object' && '__bigint' in (v as object)) {
            return BigInt((v as { __bigint: string }).__bigint);
          }
          return v;
        },
      }),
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
