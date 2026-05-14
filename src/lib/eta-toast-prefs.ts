import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_TOAST_PREFS, type ToastPrefs } from "@/lib/eta-math";

interface State extends ToastPrefs {
  set: (patch: Partial<ToastPrefs>) => void;
  reset: () => void;
}

export const useEtaToastPrefs = create<State>()(
  persist(
    (set) => ({
      ...DEFAULT_TOAST_PREFS,
      set: (patch) => set((s) => ({ ...s, ...patch })),
      reset: () => set({ ...DEFAULT_TOAST_PREFS }),
    }),
    { name: "ilwir.eta.toast.prefs" },
  ),
);
