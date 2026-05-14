import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Manual motion preference override.
 *
 * - "auto"   → follow the OS `prefers-reduced-motion` setting
 * - "reduce" → force reduced motion across atmosphere, celebrations, ETA toasts
 * - "full"   → force full motion regardless of OS setting
 *
 * This is a global app preference stored client-side; it only affects
 * presentation (animations + ETA-shift toast gating) and never blocks data.
 */
export type MotionMode = "auto" | "reduce" | "full";

interface State {
  mode: MotionMode;
  setMode: (mode: MotionMode) => void;
  reset: () => void;
}

export const useMotionPrefsStore = create<State>()(
  persist(
    (set) => ({
      mode: "auto",
      setMode: (mode) => set({ mode }),
      reset: () => set({ mode: "auto" }),
    }),
    { name: "ilwir.motion.prefs" },
  ),
);

/**
 * Pure resolver — combines the manual override with the OS preference.
 * Kept dependency-free so unit tests can exercise it without React.
 */
export function resolveReducedMotion(
  mode: MotionMode,
  osPrefersReduced: boolean,
): boolean {
  if (mode === "reduce") return true;
  if (mode === "full") return false;
  return !!osPrefersReduced;
}
