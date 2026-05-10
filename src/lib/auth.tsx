/**
 * Auth scaffolding for Phase 3. Real Supabase wiring lands in Phase 5.
 * This module exposes a hook + types so route guards and UI can be built now
 * against a stable interface.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  avatarUrl?: string;
}

interface AuthState {
  user: AuthUser | null;
  isAuthenticated: boolean;
  hydrated: boolean;
  setUser: (u: AuthUser | null) => void;
  signOut: () => void;
}

export const useAuth = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      isAuthenticated: false,
      hydrated: false,
      setUser: (u) => set({ user: u, isAuthenticated: !!u, hydrated: true }),
      signOut: () => set({ user: null, isAuthenticated: false }),
    }),
    {
      name: "ilwir-auth",
      onRehydrateStorage: () => (state) => {
        state?.setUser(state.user);
      },
    },
  ),
);
