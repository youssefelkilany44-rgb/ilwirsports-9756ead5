import { create } from "zustand";
import { persist } from "zustand/middleware";

export type BarakahIntensity = "subtle" | "standard" | "cinematic";

interface AppState {
  barakah: boolean;
  barakahIntensity: BarakahIntensity;
  toggleBarakah: () => void;
  setBarakah: (v: boolean) => void;
  setBarakahIntensity: (v: BarakahIntensity) => void;
  cycleBarakahIntensity: () => void;
}

const ORDER: BarakahIntensity[] = ["subtle", "standard", "cinematic"];

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      barakah: false,
      barakahIntensity: "standard",
      toggleBarakah: () => set((s) => ({ barakah: !s.barakah })),
      setBarakah: (v) => set({ barakah: v }),
      setBarakahIntensity: (v) => set({ barakahIntensity: v }),
      cycleBarakahIntensity: () =>
        set((s) => ({
          barakahIntensity:
            ORDER[(ORDER.indexOf(s.barakahIntensity) + 1) % ORDER.length],
        })),
    }),
    { name: "ilwir-app" },
  ),
);
