import type { CSSProperties } from "react";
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

export const THEME_PREFS_STORAGE_KEY = "ilwir.theme.prefs";
export const THEME_PREFS_COOKIE_NAME = "ilwir_theme";

const THEME_PREFS_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

function readThemeModeCookie(): ThemeMode | null {
  if (typeof document === "undefined") return null;
  const prefix = `${THEME_PREFS_COOKIE_NAME}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(prefix)) continue;
    return normalizeThemeMode(trimmed.slice(prefix.length));
  }
  return null;
}

interface State {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
}

export const useThemePrefsStore = create<State>()(
  persist(
    (set) => ({
      mode: readThemeModeCookie() ?? "night",
      setMode: (mode) => {
        applyThemeMode(mode);
        set({ mode });
      },
    }),
    { name: THEME_PREFS_STORAGE_KEY, skipHydration: true },
  ),
);

export function normalizeThemeMode(value: unknown): ThemeMode | null {
  return value === "day" || value === "night" ? value : null;
}

export function parsePersistedThemeMode(raw: string | null | undefined): ThemeMode | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { state?: { mode?: unknown }; mode?: unknown };
    return normalizeThemeMode(parsed?.state?.mode) ?? normalizeThemeMode(parsed?.mode);
  } catch {
    return normalizeThemeMode(raw);
  }
}

export function getThemeDocumentAttributes(mode: ThemeMode): {
  className?: string;
  style: CSSProperties;
} {
  return {
    className: mode === "day" ? "light" : undefined,
    style: { colorScheme: mode === "day" ? "light" : "dark" },
  };
}

export function persistThemeModeCookie(mode: ThemeMode) {
  if (typeof document === "undefined") return;
  document.cookie = `${THEME_PREFS_COOKIE_NAME}=${mode}; Path=/; Max-Age=${THEME_PREFS_COOKIE_MAX_AGE}; SameSite=Lax`;
}

export function clearThemeModeCookie() {
  if (typeof document === "undefined") return;
  document.cookie = `${THEME_PREFS_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
}

/** Imperatively apply a theme mode to the document. SSR-safe. */
export function applyThemeMode(mode: ThemeMode) {
  if (typeof document === "undefined") return;
  persistThemeModeCookie(mode);
  const root = document.documentElement;
  root.classList.toggle("light", mode === "day");
  root.style.colorScheme = mode === "day" ? "light" : "dark";
}
