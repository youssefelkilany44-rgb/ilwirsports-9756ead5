import { create } from "zustand";
import { persist } from "zustand/middleware";

export type BarakahIntensity = "subtle" | "standard" | "cinematic";
export type BarakahRenderMode = "gpu" | "cpu";

interface AppState {
  barakah: boolean;
  barakahIntensity: BarakahIntensity;
  /** Extra accessibility throttle on top of prefers-reduced-motion. */
  barakahA11yReduce: boolean;
  /** "gpu" = particles + heavy blur. "cpu" = no particles, lighter blur. */
  barakahRenderMode: BarakahRenderMode;
  /** Multiplier for animation speed (0.5 = half, 2 = double). */
  barakahSpeed: number;
  /** Multiplier for neon glow strength (0.5–2). */
  barakahGlow: number;

  toggleBarakah: () => void;
  setBarakah: (v: boolean) => void;
  setBarakahIntensity: (v: BarakahIntensity) => void;
  cycleBarakahIntensity: () => void;
  setBarakahA11yReduce: (v: boolean) => void;
  setBarakahRenderMode: (v: BarakahRenderMode) => void;
  setBarakahSpeed: (v: number) => void;
  setBarakahGlow: (v: number) => void;
}

const ORDER: BarakahIntensity[] = ["subtle", "standard", "cinematic"];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      barakah: false,
      barakahIntensity: "standard",
      barakahA11yReduce: false,
      barakahRenderMode: "gpu",
      barakahSpeed: 1,
      barakahGlow: 1,
      toggleBarakah: () => set((s) => ({ barakah: !s.barakah })),
      setBarakah: (v) => set({ barakah: v }),
      setBarakahIntensity: (v) => set({ barakahIntensity: v }),
      cycleBarakahIntensity: () =>
        set((s) => ({
          barakahIntensity:
            ORDER[(ORDER.indexOf(s.barakahIntensity) + 1) % ORDER.length],
        })),
      setBarakahA11yReduce: (v) => set({ barakahA11yReduce: v }),
      setBarakahRenderMode: (v) => set({ barakahRenderMode: v }),
      setBarakahSpeed: (v) => set({ barakahSpeed: clamp(v, 0.5, 2) }),
      setBarakahGlow: (v) => set({ barakahGlow: clamp(v, 0.5, 2) }),
    }),
    { name: "ilwir-app" },
  ),
);
