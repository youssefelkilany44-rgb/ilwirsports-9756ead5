/**
 * Lightweight i18n for ILWIR.
 *
 * Goals:
 *  - Zero deps (no i18next bloat).
 *  - SSR-safe (no window access at module load).
 *  - Persistent language choice via localStorage.
 *  - RTL handling for Arabic, applied to <html dir>.
 *  - Smart region inference (locale → language suggestion) without GPS.
 *
 * Coverage in this pass: EN, MS, AR, ID, TR, UR, FR.
 */
import * as React from "react";
import { create, useStore as zustandUseStore } from "zustand";
import { persist } from "zustand/middleware";
import { parseLocale as parseRouteLocale } from "@/lib/locales";

import { LOCALES, type Dict, type Locale } from "./i18n/i18n-types";
import en from "./i18n/locales/en";

export { LOCALES } from "./i18n/i18n-types";
export type { Dict, Locale } from "./i18n/i18n-types";

export const LOCALE_STORAGE_KEY = "ilwir.locale";
export const LOCALE_COOKIE_NAME = "ilwir_locale";

const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

function readLocaleCookieFromString(cookieHeader: string | null | undefined): Locale | null {
  if (!cookieHeader) return null;
  const prefix = `${LOCALE_COOKIE_NAME}=`;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(prefix)) continue;
    const raw = trimmed.slice(prefix.length);
    try {
      return normalizeLocale(decodeURIComponent(raw));
    } catch {
      return normalizeLocale(raw);
    }
  }
  return null;
}

/**
 * PHD5-003: resolve the initial locale isomorphically.
 *
 * The store used to seed from `document.cookie`, which is `null` during SSR, so
 * the server always rendered English while `<html dir="rtl">` came from the
 * Cookie header — a guaranteed #418 on every translated string for ar/ur.
 *
 * The server branch reads the request Cookie header so the SSR tree and first
 * client render resolve the SAME locale.
 *
 * `createIsomorphicFn` returns a callable whose branch is picked at build time,
 * but in a single-process test environment both branches exist. The testable
 * entry point is `resolveInitialLocale`, which takes the cookie header
 * explicitly; the isomorphic wrapper only supplies it per environment.
 */
export function resolveInitialLocaleFromCookieHeader(
  cookieHeader: string | null | undefined,
): Locale {
  return readLocaleCookieFromString(cookieHeader) ?? "en";
}

/**
 * Server-side cookie header accessor. Kept behind a dynamic import so the
 * client bundle never pulls `@tanstack/react-start/server`. Returns `null`
 * outside a request scope (including every browser call site).
 */
function readServerCookieHeader(): string | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("@tanstack/react-start/server") as {
      getRequest?: () => { headers?: { get(name: string): string | null } } | undefined;
    };
    const request = mod.getRequest?.();
    return request?.headers?.get("cookie") ?? null;
  } catch {
    return null;
  }
}

/**
 * Resolve the locale to seed the store with, for the current environment.
 *
 * Zustand v5 captures `getInitialState()` once at store creation and uses it as
 * the SSR snapshot, so the locale MUST be correct at module init — mutating the
 * store afterwards cannot fix the server render (verified in
 * `node_modules/zustand/react.js`). Hence:
 *   - in a request scope → the request Cookie header (server),
 *   - otherwise → `document.cookie` (browser),
 *   - otherwise → "en".
 *
 * This uses a plain `typeof document` guard instead of `createIsomorphicFn` to
 * avoid requiring every test mock of `@tanstack/react-start` to export the
 * isomorphic builder. The `require("@tanstack/react-start/server")` inside
 * `readServerCookieHeader` is already lazy, so there is no client-bundle leak.
 */
export function getInitialLocale(): Locale {
  // Browser path — preferred when document is available (client, jsdom tests).
  if (typeof document !== "undefined") {
    return readLocaleCookie() ?? "en";
  }
  // Server path — read the request Cookie header directly.
  const fromRequest = readServerCookieHeader();
  return resolveInitialLocaleFromCookieHeader(fromRequest);
}

function readLocaleCookie(): Locale | null {
  if (typeof document === "undefined") return null;
  return readLocaleCookieFromString(document.cookie);
}

export const LOCALE_META: Record<
  Locale,
  { label: string; native: string; dir: "ltr" | "rtl"; flag: string }
> = {
  en: { label: "English", native: "English", dir: "ltr", flag: "🇬🇧" },
  ms: { label: "Malay", native: "Bahasa Melayu", dir: "ltr", flag: "🇲🇾" },
  ar: { label: "Arabic", native: "العربية", dir: "ltr", flag: "🇸🇦" },
  id: { label: "Indonesian", native: "Bahasa Indonesia", dir: "ltr", flag: "🇮🇩" },
  tr: { label: "Turkish", native: "Türkçe", dir: "ltr", flag: "🇹🇷" },
  ur: { label: "Urdu", native: "اردو", dir: "ltr", flag: "🇵🇰" },
  fr: { label: "French", native: "Français", dir: "ltr", flag: "🇫🇷" },
  zh: { label: "Chinese (Simplified)", native: "中文（简体）", dir: "ltr", flag: "🇨🇳" },
};


/**
 * Locale dictionaries — one module per locale, loaded on demand.
 *
 * Inlining all eight dictionaries in the entry chunk cost ~4.85 MB of the root
 * bundle before anything rendered. English stays in the entry (it is the
 * fallback for every key), and the other seven are imported the first time a
 * request needs them. The strings are byte-identical to the previous inline
 * tables; they are generated from `./dictionaries`.
 */
const DICTS: Partial<Record<Locale, Dict>> = { en };

const LOCALE_LOADERS: Record<Locale, () => Promise<{ default: Dict }>> = {
  en: async () => ({ default: en }),
  ms: () => import("./i18n/locales/ms"),
  ar: () => import("./i18n/locales/ar"),
  id: () => import("./i18n/locales/id"),
  tr: () => import("./i18n/locales/tr"),
  ur: () => import("./i18n/locales/ur"),
  fr: () => import("./i18n/locales/fr"),
  zh: () => import("./i18n/locales/zh"),
};

const localeDictPromises = new Map<Locale, Promise<Dict>>();

export function hasLocaleDict(locale: Locale): boolean {
  return DICTS[locale] !== undefined;
}

/** Used by the root loader to hand the server-resolved dictionary to the client. */
export function registerLocaleDict(locale: Locale, dict: Dict): void {
  DICTS[locale] = dict;
}

/** Resolves once the locale's dictionary is in memory (idempotent, cached). */
export function loadLocaleDict(locale: Locale): Promise<Dict> {
  const loaded = DICTS[locale];
  if (loaded) return Promise.resolve(loaded);
  const pending = localeDictPromises.get(locale);
  if (pending) return pending;
  const promise = LOCALE_LOADERS[locale]().then(
    (mod) => {
      DICTS[locale] = mod.default;
      localeDictPromises.delete(locale);
      return mod.default;
    },
    (error: unknown) => {
      localeDictPromises.delete(locale);
      throw error;
    },
  );
  localeDictPromises.set(locale, promise);
  return promise;
}


interface State {
  locale: Locale;
  /**
   * Bumped when a lazily loaded dictionary lands, so every `useI18n` consumer
   * re-renders with the newly available strings.
   */
  dictVersion: number;
  setLocale: (l: Locale) => void;
}

/**
 * Store factory — exported so tests can create an isolated store with an
 * explicit initial locale, which is the only way to exercise the SSR snapshot
 * (zustand captures `getInitialState()` once at creation).
 */
export function createLocaleStore(initialLocale: Locale = getInitialLocale()) {
  return create<State>()(
    persist(
      (set) => ({
        locale: initialLocale,
        dictVersion: 0,
        setLocale: (locale) => {
          persistLocaleCookie(locale);
          applyLocaleDocumentAttributes(locale);
          set({ locale });
          if (!hasLocaleDict(locale)) {
            void loadLocaleDict(locale).then(
              () => set((state) => ({ dictVersion: state.dictVersion + 1 })),
              () => undefined,
            );
          }
        },
      }),
      { name: LOCALE_STORAGE_KEY, skipHydration: true },
    ),
  );
}

/**
 * 021 FR-001 — the locale store is owned by one app instance, seeded from the
 * request. There is no module-level instance. Consumers call `useLocaleStore(selector)`
 * exactly as before; the selector now reads the provider's store.
 */
type LocaleStore = ReturnType<typeof createLocaleStore>;
const LocaleStoreContext = React.createContext<LocaleStore | null>(null);

/**
 * 021 FR-001 / FR-040 — `initial` is the server-negotiated request locale
 * (route → cookie → profile → Accept-Language → en). It is authoritative for
 * the first client tree, so a persisted value may never replace it: doing so
 * reintroduces the SSR/client divergence this cutover exists to remove. Only an
 * explicit `setLocale` (a real user choice) changes the locale afterwards.
 */
export function LocaleStoreProvider({
  initial,
  dict,
  children,
}: {
  initial: Locale;
  /** Server-resolved dictionary for `initial`, so SSR and hydration agree. */
  dict?: Dict;
  children: React.ReactNode;
}) {
  // Register before the first render: the client must hydrate with exactly the
  // strings the server rendered, so there is no English flash and no mismatch.
  if (dict) registerLocaleDict(initial, dict);
  const [store] = React.useState<LocaleStore>(() => createLocaleStore(initial));
  const hydratedRef = React.useRef(false);
  React.useEffect(() => {
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      store.persist.rehydrate();
      store.setState({ locale: initial });
    }
  }, [store, initial]);
  return <LocaleStoreContext.Provider value={store}>{children}</LocaleStoreContext.Provider>;
}

/**
 * Selector hook. Throws outside the provider so a missing provider fails loudly
 * instead of silently reading "en".
 */
export function useLocaleStore<T>(selector: (s: State) => T): T {
  const store = React.useContext(LocaleStoreContext);
  if (!store) throw new Error("useLocaleStore must be used inside LocaleStoreProvider");
  return zustandUseStore(store, selector);
}

export function normalizeLocale(value: unknown): Locale | null {
  return typeof value === "string" && LOCALES.includes(value as Locale) ? (value as Locale) : null;
}

export function parsePersistedLocale(raw: string | null | undefined): Locale | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { state?: { locale?: unknown }; locale?: unknown };
    return normalizeLocale(parsed?.state?.locale) ?? normalizeLocale(parsed?.locale);
  } catch {
    return normalizeLocale(raw);
  }
}

export function getLocaleDocumentAttributes(locale: Locale): { lang: string; dir: "ltr" | "rtl" } {
  return { lang: locale === "zh" ? "zh-Hans" : locale, dir: LOCALE_META[locale].dir };
}

export function persistLocaleCookie(locale: Locale) {
  if (typeof document === "undefined") return;
  document.cookie = `${LOCALE_COOKIE_NAME}=${locale}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE}; SameSite=Lax`;
}

export function clearLocaleCookie() {
  if (typeof document === "undefined") return;
  document.cookie = `${LOCALE_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
}

export function applyLocaleDocumentAttributes(locale: Locale) {
  if (typeof document === "undefined") return;
  const attributes = getLocaleDocumentAttributes(locale);
  document.documentElement.setAttribute("lang", attributes.lang);
  document.documentElement.setAttribute("dir", attributes.dir);
}

export function inferLocale(opts?: { navigatorLanguage?: string }): Locale {
  const raw =
    opts?.navigatorLanguage ?? (typeof navigator !== "undefined" ? navigator.language : undefined);
  if (!raw) return "en";
  const lang = raw.toLowerCase().split("-")[0];
  switch (lang) {
    case "ms":
    case "id":
    case "tr":
    case "ur":
    case "fr":
    case "ar":
    case "zh":
    case "en":
      return lang as Locale;
    default:
      return "en";
  }
}

/**
 * Key coverage for one locale. The dictionary must already be in memory
 * (`await loadLocaleDict(locale)`); `loaded: false` means the caller asked
 * before the module arrived and no comparison was made.
 */
export function translationCoverage(locale: Locale) {
  const required = Object.keys(en);
  const dictionary = DICTS[locale];
  if (!dictionary) {
    return { required: required.length, loaded: false, missing: [] as string[], identicalToEnglish: [] as string[] };
  }
  return {
    required: required.length,
    loaded: true,
    missing: required.filter((key) => !dictionary[key]?.trim()),
    identicalToEnglish:
      locale === "en"
        ? []
        : required.filter((key) => dictionary[key]?.trim() && dictionary[key] === en[key]),
  };
}

/**
 * CLDR plural category for a count, memoised per locale.
 *
 * Falls back to the English-shaped one/other split if Intl.PluralRules is
 * unavailable or throws — a wrong plural is a blemish, a crash is a blank tab.
 */
const PLURAL_RULES = new Map<Locale, Intl.PluralRules | null>();

export function pluralCategory(locale: Locale, count: number): string {
  if (!PLURAL_RULES.has(locale)) {
    try {
      PLURAL_RULES.set(locale, new Intl.PluralRules(locale));
    } catch {
      PLURAL_RULES.set(locale, null);
    }
  }
  const rules = PLURAL_RULES.get(locale);
  if (!rules) return count === 1 ? "one" : "other";
  try {
    return rules.select(count);
  } catch {
    return count === 1 ? "one" : "other";
  }
}

/**
 * Resolve `key` to its plural variant when the caller passed a numeric `count`
 * and the dictionary defines one.
 *
 * The dictionaries are flat, so a pluralised message is stored as sibling keys
 * (`x.one`, `x.other`, plus `zero/two/few/many` for Arabic and Urdu). Messages
 * with no plural variants are untouched, which is why no call site had to
 * change: `t("clubs.count.members", { count })` used to render the literal
 * "1 MEMBERS" and now selects the right form per locale.
 */
function pluralKey(locale: Locale, key: string, values?: Record<string, string | number>): string {
  const count = values?.count;
  if (typeof count !== "number" || !Number.isFinite(count)) return key;
  const exact = `${key}.${pluralCategory(locale, count)}`;
  if (DICTS[locale]?.[exact] ?? en[exact]) return exact;
  const other = `${key}.other`;
  if (DICTS[locale]?.[other] ?? en[other]) return other;
  return key;
}

export function translate(
  locale: Locale,
  key: string,
  values?: Record<string, string | number>,
): string {
  const resolved = pluralKey(locale, key, values);
  const localized = DICTS[locale]?.[resolved];
  const fallback = en[resolved];
  let result = localized ?? fallback ?? key;
  if (import.meta.env.DEV && locale !== "en" && !localized) result = `⟦${key}⟧`;
  if (!values) return result;
  return result.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : match,
  );
}

export function useI18n() {
  const locale = useLocaleStore((s) => s.locale);
  const setLocale = useLocaleStore((s) => s.setLocale);
  const dictVersion = useLocaleStore((s) => s.dictVersion);

  const t = React.useCallback(
    (key: string, values?: Record<string, string | number>) => translate(locale, key, values),
    [locale, dictVersion],
  );
  const dir = LOCALE_META[locale].dir;

  return { locale, setLocale, t, dir };
}

export function I18nDirEffect() {
  const { locale, dir } = useI18n();
  React.useEffect(() => {
    if (typeof document === "undefined") return;
    const routeLocale = parseRouteLocale(window.location.pathname.split("/").filter(Boolean)[0]);
    if (routeLocale) {
      document.documentElement.setAttribute("lang", routeLocale.code);
      document.documentElement.setAttribute("dir", routeLocale.dir);
      return;
    }
    persistLocaleCookie(locale);
    applyLocaleDocumentAttributes(locale);
  }, [locale, dir]);
  return null;
}
