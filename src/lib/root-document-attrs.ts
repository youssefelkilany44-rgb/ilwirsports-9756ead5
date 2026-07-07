import type { CSSProperties } from "react";
import {
  getLocaleDocumentAttributes,
  LOCALE_COOKIE_NAME,
  parsePersistedLocale,
} from "@/lib/i18n";
import {
  getThemeDocumentAttributes,
  parsePersistedThemeMode,
  THEME_PREFS_COOKIE_NAME,
} from "@/lib/theme-prefs";

export type RootDocumentAttributes = {
  lang: string;
  dir: "ltr" | "rtl";
  className?: string;
  style: CSSProperties;
};

function readCookie(header: string | null | undefined, name: string): string | null {
  if (!header) return null;
  const prefix = `${name}=`;
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(prefix)) continue;
    const value = trimmed.slice(prefix.length);
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}

export function getRootDocumentAttributesFromCookieHeader(
  cookieHeader: string | null | undefined,
): RootDocumentAttributes {
  const locale = parsePersistedLocale(readCookie(cookieHeader, LOCALE_COOKIE_NAME)) ?? "en";
  const themeMode = parsePersistedThemeMode(readCookie(cookieHeader, THEME_PREFS_COOKIE_NAME)) ?? "night";
  return {
    ...getLocaleDocumentAttributes(locale),
    ...getThemeDocumentAttributes(themeMode),
  };
}