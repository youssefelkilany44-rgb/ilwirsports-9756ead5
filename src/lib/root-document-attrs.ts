import type { CSSProperties } from "react";
import { getLocaleDocumentAttributes, LOCALE_COOKIE_NAME, parsePersistedLocale } from "@/lib/i18n";
import {
  CLARITY_PREFS_COOKIE_NAME,
  getThemeDocumentAttributes,
  parsePersistedClarityMode,
  parsePersistedThemeMode,
  THEME_PREFS_COOKIE_NAME,
} from "@/lib/theme-prefs";
import { parseLocale as parseRouteLocale } from "@/lib/locales";

export type RootDocumentAttributes = {
  lang: string;
  dir: "ltr" | "rtl";
  className?: string;
  style: CSSProperties;
  "data-clarity"?: "high";
};

function readCookie(header: string | null | undefined, name: string): string | null {
  if (!header) return null;
  const prefix = `${name}=`;
  // Take the LAST match, not the first. Browsers order same-name cookies by
  // path length, narrowest first, so a stale copy scoped to /settings arrives
  // ahead of the path-wide copy the app writes. Reading the first match let a
  // legacy path-scoped cookie override the visitor's choice on every load.
  let raw: string | null = null;
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(prefix)) continue;
    raw = trimmed.slice(prefix.length);
  }
  if (raw === null) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function getRootDocumentAttributesFromCookieHeader(
  cookieHeader: string | null | undefined,
  opts?: { pathname?: string | null | undefined },
): RootDocumentAttributes {
  const routeLocale = parseRouteLocale(opts?.pathname?.split("/").filter(Boolean)[0]);
  const locale = parsePersistedLocale(readCookie(cookieHeader, LOCALE_COOKIE_NAME)) ?? "en";
  const themeMode =
    parsePersistedThemeMode(readCookie(cookieHeader, THEME_PREFS_COOKIE_NAME)) ?? "night";
  const clarityMode =
    parsePersistedClarityMode(readCookie(cookieHeader, CLARITY_PREFS_COOKIE_NAME)) ?? "standard";
  const localeAttrs = routeLocale
    ? { lang: routeLocale.code, dir: routeLocale.dir }
    : getLocaleDocumentAttributes(locale);
  return {
    ...localeAttrs,
    ...getThemeDocumentAttributes(themeMode, clarityMode),
  };
}
