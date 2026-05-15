import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * App theme preference.
 *
 * - "night" → default matte-black luxury theme
 * - "day"   → high-contrast white background theme
 *
 * Applied by toggling the `.light` class on <html>. All token overrides live
 * in src/styles.css under `.light`.
 */
export type ThemeMode = "night" | "day";

interface State {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
}

export const useThemePrefsStore = create<State>()(
  persist(
    (set) => ({
      mode: "night",
      setMode: (mode) => set({ mode }),
    }),
    { name: "ilwir.theme.prefs" },
  ),
);

/** Imperatively apply a theme mode to the document. SSR-safe. */
export function applyThemeMode(mode: ThemeMode) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("light", mode === "day");
  root.style.colorScheme = mode === "day" ? "light" : "dark";
}
