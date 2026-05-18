import { create } from "zustand";
import { persist } from "zustand/middleware";
import { setHapticEnabled } from "@/lib/haptics";

interface State {
  enabled: boolean;
  setEnabled: (v: boolean) => void;
}

export const useHapticsPrefsStore = create<State>()(
  persist(
    (set) => ({
      enabled: true,
      setEnabled: (v) => {
        setHapticEnabled(v);
        set({ enabled: v });
      },
    }),
    {
      name: "ilwir.haptics.prefs",
      onRehydrateStorage: () => (state) => {
        if (state) setHapticEnabled(state.enabled);
      },
    },
  ),
);
