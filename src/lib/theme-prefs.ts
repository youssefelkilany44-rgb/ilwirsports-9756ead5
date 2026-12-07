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
export type ClarityMode = "standard" | "high";

export const THEME_PREFS_STORAGE_KEY = "ilwir.theme.prefs";
export const THEME_PREFS_COOKIE_NAME = "ilwir_theme";
export const CLARITY_PREFS_COOKIE_NAME = "ilwir_clarity";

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

function readClarityModeCookie(): ClarityMode | null {
  if (typeof document === "undefined") return null;
  const prefix = `${CLARITY_PREFS_COOKIE_NAME}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(prefix)) continue;
    return normalizeClarityMode(trimmed.slice(prefix.length));
  }
  return null;
}

interface State {
  mode: ThemeMode;
  clarity: ClarityMode;
  setMode: (mode: ThemeMode) => void;
  setClarity: (clarity: ClarityMode) => void;
}

/** Contrast pass: true when the OS asks for more contrast (prefers-contrast: more). */
function prefersHighContrast(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-contrast: more)").matches;
}

export const useThemePrefsStore = create<State>()(
  persist(
    (set) => ({
      mode: readThemeModeCookie() ?? "night",
      // Contrast pass: with no explicit user choice, honor the OS-level
      // prefers-contrast: more request by starting in High-Clarity mode.
      clarity: readClarityModeCookie() ?? (prefersHighContrast() ? "high" : "standard"),
      setMode: (mode) => {
        applyThemeMode(mode);
        set({ mode });
      },
      setClarity: (clarity) => {
        applyClarityMode(clarity);
        set({ clarity });
      },
    }),
    { name: THEME_PREFS_STORAGE_KEY, skipHydration: true },
  ),
);

export function normalizeThemeMode(value: unknown): ThemeMode | null {
  return value === "day" || value === "night" ? value : null;
}

export function normalizeClarityMode(value: unknown): ClarityMode | null {
  return value === "high" || value === "standard" ? value : null;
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

export function parsePersistedClarityMode(raw: string | null | undefined): ClarityMode | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { state?: { clarity?: unknown }; clarity?: unknown };
    return normalizeClarityMode(parsed?.state?.clarity) ?? normalizeClarityMode(parsed?.clarity);
  } catch {
    return normalizeClarityMode(raw);
  }
}

export function getThemeDocumentAttributes(
  mode: ThemeMode,
  clarity: ClarityMode = "standard",
): {
  className?: string;
  style: CSSProperties;
  "data-clarity"?: "high";
} {
  return {
    className: mode === "day" ? "light" : undefined,
    style: { colorScheme: mode === "day" ? "light" : "dark" },
    ...(clarity === "high" ? { "data-clarity": "high" as const } : {}),
  };
}

export function persistThemeModeCookie(mode: ThemeMode) {
  if (typeof document === "undefined") return;
  document.cookie = `${THEME_PREFS_COOKIE_NAME}=${mode}; Path=/; Max-Age=${THEME_PREFS_COOKIE_MAX_AGE}; SameSite=Lax`;
}

export function persistClarityModeCookie(clarity: ClarityMode) {
  if (typeof document === "undefined") return;
  if (clarity === "high") {
    document.cookie = `${CLARITY_PREFS_COOKIE_NAME}=high; Path=/; Max-Age=${THEME_PREFS_COOKIE_MAX_AGE}; SameSite=Lax`;
  } else {
    document.cookie = `${CLARITY_PREFS_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
  }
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

/** Imperatively apply High-Clarity mode to the document. SSR-safe. */
export function applyClarityMode(clarity: ClarityMode) {
  if (typeof document === "undefined") return;
  persistClarityModeCookie(clarity);
  const root = document.documentElement;
  if (clarity === "high") {
    root.setAttribute("data-clarity", "high");
  } else {
    root.removeAttribute("data-clarity");
  }
}
