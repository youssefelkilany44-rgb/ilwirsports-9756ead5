/**
 * 021 FR-040 — pure request-locale precedence.
 * Order: route → explicit choice cookie → profile → weighted Accept-Language → en.
 * Only supported locales count; an unsupported value falls through to the next step.
 * Pure (no I/O) so the loader and the tests use the same function.
 */
import { LOCALES, type Locale } from "@/lib/i18n";

export type LocaleSource = "route" | "cookie" | "profile" | "header" | "default";
export interface ResolvedLocale {
  locale: Locale;
  dir: "ltr" | "rtl";
  source: LocaleSource;
}

// R174: Text-only localization — lock global layout direction permanently LTR
// across all 8 locales (including Arabic & Urdu) while preserving localized lang.
const RTL: ReadonlySet<Locale> = new Set<Locale>();

function supported(value: string | null | undefined): Locale | null {
  if (!value) return null;
  const tag = value.trim().replace(/_/g, "-");
  if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(tag)) return null;
  const lang = tag.toLowerCase().split("-")[0];
  return (LOCALES as readonly string[]).includes(lang) ? (lang as Locale) : null;
}

/** Highest-q supported language from an Accept-Language header. */
function fromAcceptLanguage(header: string | null | undefined): Locale | null {
  if (!header) return null;
  let best: { loc: Locale; q: number } | null = null;
  for (const part of header.split(",")) {
    const [tag, ...params] = part.trim().split(";");
    const loc = supported(tag);
    if (!loc) continue;
    const qParam = params.find((p) => p.trim().startsWith("q="));
    const q = qParam ? Number(qParam.trim().slice(2)) : 1;
    if (!Number.isFinite(q) || q <= 0 || q > 1) continue;
    if (!best || q > best.q) best = { loc, q };
  }
  return best?.q ? best.loc : null;
}

export function resolveRequestLocale(input: {
  routeLocale?: string | null;
  cookie?: string | null;
  profileLocale?: string | null;
  acceptLanguage?: string | null;
}): ResolvedLocale {
  const steps: Array<[LocaleSource, Locale | null]> = [
    ["route", supported(input.routeLocale)],
    ["cookie", supported(input.cookie)],
    ["profile", supported(input.profileLocale)],
    ["header", fromAcceptLanguage(input.acceptLanguage)],
  ];
  for (const [source, locale] of steps) {
    if (locale) return { locale, dir: RTL.has(locale) ? "rtl" : "ltr", source };
  }
  return { locale: "en", dir: "ltr", source: "default" };
}
