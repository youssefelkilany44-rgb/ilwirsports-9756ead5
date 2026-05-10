import { create } from "zustand";
import { persist } from "zustand/middleware";

interface AppState {
  barakah: boolean;
  toggleBarakah: () => void;
  setBarakah: (v: boolean) => void;
  dhikr: number;
  dhikrTarget: number;
  incDhikr: () => void;
  resetDhikr: () => void;
  setDhikrTarget: (n: number) => void;
}

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      barakah: false,
      toggleBarakah: () => set((s) => ({ barakah: !s.barakah })),
      setBarakah: (v) => set({ barakah: v }),
      dhikr: 0,
      dhikrTarget: 33,
      incDhikr: () => set((s) => ({ dhikr: s.dhikr + 1 })),
      resetDhikr: () => set({ dhikr: 0 }),
      setDhikrTarget: (n) => set({ dhikrTarget: Math.max(1, n) }),
    }),
    { name: "ilwir-app" },
  ),
);
