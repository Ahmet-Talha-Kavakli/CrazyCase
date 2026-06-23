'use client';

import { useEffect, useMemo, type ReactNode } from 'react';
import { create } from 'zustand';

/**
 * Inventory-selection contract shared between game pages and the global
 * inventory sidebar.
 *
 * Originally implemented as a React Context that pages mounted via
 * `InventorySelectionProvider`. That worked when both consumer (page) and
 * subscriber (sidebar) sat under the same parent, but our root layout puts the
 * sidebar as a *sibling* of `<main>` — so a Provider mounted inside a page
 * could never reach the sidebar. The sidebar always saw `selection === null`
 * and disabled every tile.
 *
 * Solution: back the contract with a Zustand store. Pages "install" their
 * contract by calling `useInstallInventorySelection({ selectedIds,
 * onSelectionChange, disabled })`; the sidebar reads via `useSelectionContext`.
 * No tree relationship required.
 */

interface SelectionState {
  selectedIds: string[];
  /** Whether tiles should be locked (game in progress / wrong mode). */
  disabled: boolean;
  /** Set by the active page each render. */
  onSelectionChange: ((ids: string[]) => void) | null;
  /** Replace the entire contract — typically called by the install hook. */
  install: (next: {
    selectedIds: string[];
    disabled: boolean;
    onSelectionChange: (ids: string[]) => void;
  }) => void;
  /** Clear when a page unmounts. */
  uninstall: () => void;
}

const useSelectionStore = create<SelectionState>()((set) => ({
  selectedIds: [],
  disabled: false,
  onSelectionChange: null,
  install: ({ selectedIds, disabled, onSelectionChange }) =>
    set({ selectedIds, disabled, onSelectionChange }),
  uninstall: () =>
    set({ selectedIds: [], disabled: false, onSelectionChange: null }),
}));

export interface InventorySelectionContextValue {
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
  disabled: boolean;
}

/**
 * Game page wrapper. Keeps prop-drilling identical to the old Context API so
 * existing call sites don't change. Internally installs the page's selection
 * contract into the global store on mount and clears it on unmount.
 */
export function InventorySelectionProvider({
  value,
  children,
}: {
  value: InventorySelectionContextValue;
  children: ReactNode;
}) {
  const install = useSelectionStore((s) => s.install);
  const uninstall = useSelectionStore((s) => s.uninstall);

  useEffect(() => {
    install({
      selectedIds: value.selectedIds,
      disabled: value.disabled,
      onSelectionChange: value.onSelectionChange,
    });
    return () => uninstall();
    // We intentionally re-install on every change in any of these — Zustand
    // shallow-compares, so the sidebar only re-renders when actually different.
  }, [value.selectedIds, value.disabled, value.onSelectionChange, install, uninstall]);

  return <>{children}</>;
}

/**
 * Subscribed by the sidebar. Returns the current contract, or `null` when no
 * page has installed one (the sidebar then renders as read-only).
 */
export function useSelectionContext(): InventorySelectionContextValue | null {
  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const disabled = useSelectionStore((s) => s.disabled);
  const onSelectionChange = useSelectionStore((s) => s.onSelectionChange);
  return useMemo<InventorySelectionContextValue | null>(() => {
    if (onSelectionChange === null) return null;
    return { selectedIds, disabled, onSelectionChange };
  }, [selectedIds, disabled, onSelectionChange]);
}
