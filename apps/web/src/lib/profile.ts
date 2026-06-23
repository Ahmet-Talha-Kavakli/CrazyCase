'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface PlayerProfile {
  playerId: string;
  username: string;
  joinedAt: number;
  /** Instance ID of the skin pinned to the profile header. Null = not set. */
  pinnedInstanceId: string | null;
  /** Stable across tabs; the crash room may still attach per-tab session identities. */
  initialised: boolean;
}

interface ProfileState extends PlayerProfile {
  setUsername: (next: string) => void;
  setPinnedInstanceId: (id: string | null) => void;
  initialise: () => void;
}

function generateUsername(): string {
  const adjectives = ['Quick', 'Calm', 'Bold', 'Lucky', 'Sharp', 'Smooth', 'Sly', 'Iron', 'Bright', 'Silent'];
  const animals = ['Falcon', 'Bear', 'Wolf', 'Otter', 'Hawk', 'Lynx', 'Fox', 'Panther', 'Eagle', 'Cobra'];
  const a = adjectives[Math.floor(Math.random() * adjectives.length)]!;
  const b = animals[Math.floor(Math.random() * animals.length)]!;
  const n = Math.floor(Math.random() * 9000) + 1000;
  return `${a}${b}${n}`;
}

function uuid(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `pid-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const useProfile = create<ProfileState>()(
  persist(
    (set, get) => ({
      playerId: '',
      username: '',
      joinedAt: 0,
      pinnedInstanceId: null,
      initialised: false,
      initialise: () => {
        if (get().initialised) return;
        set({
          playerId: uuid(),
          username: generateUsername(),
          joinedAt: Date.now(),
          pinnedInstanceId: null,
          initialised: true,
        });
      },
      setUsername: (next) => {
        const cleaned = next.trim().slice(0, 24);
        if (cleaned.length < 2) return;
        set({ username: cleaned });
      },
      setPinnedInstanceId: (id) => {
        set({ pinnedInstanceId: id });
      },
    }),
    {
      name: 'crazycase.profile.v1',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
