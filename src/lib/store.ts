import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface BarakahOrigin {
  x: number;
  y: number;
  seq: number;
}

interface AppState {
  barakah: boolean;
  /** Non-persisted tap/button coordinates for the Barakah liquid-gold bloom. */
  barakahOrigin: BarakahOrigin | null;
  toggleBarakah: (origin?: { x: number; y: number }) => void;
  setBarakah: (v: boolean) => void;
}

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      barakah: false,
      barakahOrigin: null,
      toggleBarakah: (origin) =>
        set((s) => ({
          barakah: !s.barakah,
          barakahOrigin: origin
            ? { x: origin.x, y: origin.y, seq: (s.barakahOrigin?.seq ?? 0) + 1 }
            : s.barakahOrigin,
        })),
      setBarakah: (v) => set({ barakah: v }),
    }),
    {
      name: "ilwir-app",
      partialize: (s) => ({ barakah: s.barakah }),
    },
  ),
);
