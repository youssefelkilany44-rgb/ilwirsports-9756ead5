import { create } from "zustand";
import { persist } from "zustand/middleware";

interface AppState {
  barakah: boolean;
  toggleBarakah: () => void;
  setBarakah: (v: boolean) => void;
}

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      barakah: false,
      toggleBarakah: () => set((s) => ({ barakah: !s.barakah })),
      setBarakah: (v) => set({ barakah: v }),
    }),
    { name: "ilwir-app" },
  ),
);
