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

function syncBarakahDocumentAttr(enabled: boolean) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-barakah", enabled ? "on" : "off");
}

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      barakah: false,
      barakahOrigin: null,
      toggleBarakah: (origin) =>
        set((s) => {
          const next = !s.barakah;
          syncBarakahDocumentAttr(next);
          return {
            barakah: next,
            barakahOrigin: origin
              ? { x: origin.x, y: origin.y, seq: (s.barakahOrigin?.seq ?? 0) + 1 }
              : s.barakahOrigin,
          };
        }),
      setBarakah: (v) => {
        syncBarakahDocumentAttr(v);
        set({ barakah: v });
      },
    }),
    {
      name: "ilwir-app",
      partialize: (s) => ({ barakah: s.barakah }),
      onRehydrateStorage: () => (state) => {
        if (state) syncBarakahDocumentAttr(state.barakah);
      },
    },
  ),
);
