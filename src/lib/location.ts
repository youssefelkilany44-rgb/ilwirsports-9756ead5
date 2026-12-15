/**
 * Smart Location Resolver
 *
 * Determines the user's approximate region without forcing GPS permission.
 * Resolution priority (highest first):
 *   1. user      — saved preference on profiles_private (or manual override)
 *   2. saved     — last-selected region cached in localStorage
 *   3. locale    — navigator.language country hint (e.g. en-MY → MY)
 *   4. timezone  — Intl timezone → country (Asia/Kuala_Lumpur → MY)
 *   5. ip        — server-side Cloudflare cf-ipcountry header
 *   6. default   — fallback (MY)
 *
 * Precise GPS is OPTIONAL and only requested via requestPreciseLocation()
 * when a feature explicitly needs distance.
 */

import { useEffect, useState, useCallback } from "react";

export type LocationSource = "user" | "saved" | "locale" | "timezone" | "ip" | "gps" | "default";

export type Region = {
  country: string; // ISO-3166 alpha-2 (e.g. "MY")
  countryName?: string;
  city: string | null;
  currency: string; // ISO-4217 (e.g. "MYR")
  source: LocationSource;
  confidence: "high" | "medium" | "low";
};

export const DEFAULT_REGION: Region = {
  country: "MY",
  countryName: "Malaysia",
  city: "Kuala Lumpur",
  currency: "MYR",
  source: "default",
  confidence: "low",
};

const STORAGE_KEY = "ilwir.region.v1";
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

// Compact locale → country map (covers common BCP-47 region tags).
// We rely mostly on the BCP-47 region subtag; this map is a fallback for
// language-only locales that strongly imply a region.
const LOCALE_LANG_TO_COUNTRY: Record<string, string> = {
  ms: "MY",
  id: "ID",
  th: "TH",
  vi: "VN",
  ja: "JP",
  ko: "KR",
  zh: "CN",
  tr: "TR",
  ar: "SA",
  fa: "IR",
  ur: "PK",
  hi: "IN",
  bn: "BD",
  pt: "BR",
};

// IANA timezone → ISO country map. Compact list — covers the timezones we
// care about for ILWIR's primary markets plus major hubs.
export const TIMEZONE_TO_COUNTRY: Record<string, string> = {
  "Asia/Kuala_Lumpur": "MY",
  "Asia/Kuching": "MY",
  "Asia/Singapore": "SG",
  "Asia/Jakarta": "ID",
  "Asia/Makassar": "ID",
  "Asia/Jayapura": "ID",
  "Asia/Bangkok": "TH",
  "Asia/Manila": "PH",
  "Asia/Ho_Chi_Minh": "VN",
  "Asia/Hong_Kong": "HK",
  "Asia/Taipei": "TW",
  "Asia/Tokyo": "JP",
  "Asia/Seoul": "KR",
  "Asia/Shanghai": "CN",
  "Asia/Karachi": "PK",
  "Asia/Kolkata": "IN",
  "Asia/Dhaka": "BD",
  "Asia/Dubai": "AE",
  "Asia/Riyadh": "SA",
  "Asia/Qatar": "QA",
  "Asia/Kuwait": "KW",
  "Asia/Bahrain": "BH",
  "Asia/Muscat": "OM",
  "Asia/Istanbul": "TR",
  "Europe/Istanbul": "TR",
  "Africa/Cairo": "EG",
  "Africa/Casablanca": "MA",
  "Africa/Johannesburg": "ZA",
  "Africa/Lagos": "NG",
  "Africa/Nairobi": "KE",
  "Europe/London": "GB",
  "Europe/Dublin": "IE",
  "Europe/Paris": "FR",
  "Europe/Berlin": "DE",
  "Europe/Madrid": "ES",
  "Europe/Rome": "IT",
  "Europe/Amsterdam": "NL",
  "Europe/Lisbon": "PT",
  "America/New_York": "US",
  "America/Chicago": "US",
  "America/Denver": "US",
  "America/Los_Angeles": "US",
  "America/Toronto": "CA",
  "America/Vancouver": "CA",
  "America/Mexico_City": "MX",
  "America/Sao_Paulo": "BR",
  "America/Argentina/Buenos_Aires": "AR",
  "Australia/Sydney": "AU",
  "Australia/Melbourne": "AU",
  "Pacific/Auckland": "NZ",
};

// Default currencies per country (used when country_sports table is unreachable).
export const COUNTRY_CURRENCY: Record<string, string> = {
  MY: "MYR",
  SG: "SGD",
  ID: "IDR",
  TH: "THB",
  PH: "PHP",
  VN: "VND",
  IN: "INR",
  PK: "PKR",
  BD: "BDT",
  AE: "AED",
  SA: "SAR",
  QA: "QAR",
  KW: "KWD",
  BH: "BHD",
  OM: "OMR",
  EG: "EGP",
  MA: "MAD",
  TR: "TRY",
  GB: "GBP",
  IE: "EUR",
  FR: "EUR",
  DE: "EUR",
  ES: "EUR",
  IT: "EUR",
  NL: "EUR",
  PT: "EUR",
  US: "USD",
  CA: "CAD",
  MX: "MXN",
  BR: "BRL",
  AR: "ARS",
  AU: "AUD",
  NZ: "NZD",
  JP: "JPY",
  KR: "KRW",
  CN: "CNY",
  HK: "HKD",
  TW: "TWD",
  ZA: "ZAR",
  NG: "NGN",
  KE: "KES",
};

export const COUNTRY_NAMES: Record<string, string> = {
  MY: "Malaysia",
  SG: "Singapore",
  ID: "Indonesia",
  TH: "Thailand",
  PH: "Philippines",
  VN: "Vietnam",
  IN: "India",
  PK: "Pakistan",
  BD: "Bangladesh",
  AE: "United Arab Emirates",
  SA: "Saudi Arabia",
  QA: "Qatar",
  KW: "Kuwait",
  BH: "Bahrain",
  OM: "Oman",
  EG: "Egypt",
  MA: "Morocco",
  TR: "Türkiye",
  GB: "United Kingdom",
  IE: "Ireland",
  FR: "France",
  DE: "Germany",
  ES: "Spain",
  IT: "Italy",
  NL: "Netherlands",
  PT: "Portugal",
  US: "United States",
  CA: "Canada",
  MX: "Mexico",
  BR: "Brazil",
  AR: "Argentina",
  AU: "Australia",
  NZ: "New Zealand",
  JP: "Japan",
  KR: "South Korea",
  CN: "China",
  HK: "Hong Kong",
  TW: "Taiwan",
  ZA: "South Africa",
  NG: "Nigeria",
  KE: "Kenya",
};

export function flagEmoji(country: string): string {
  if (!country || country.length !== 2) return "🌐";
  const A = 127397;
  return String.fromCodePoint(
    ...country
      .toUpperCase()
      .split("")
      .map((c) => c.charCodeAt(0) + A),
  );
}

// ---------- Detectors (pure helpers, easy to test) ----------

export function detectFromLocale(locale: string | null | undefined): string | null {
  if (!locale) return null;
  // BCP-47: e.g. "en-MY", "ms-MY", "ar-SA"
  const parts = locale.split(/[-_]/);
  if (parts.length >= 2) {
    const region = parts[1].toUpperCase();
    if (/^[A-Z]{2}$/.test(region) && COUNTRY_NAMES[region]) return region;
  }
  const lang = parts[0]?.toLowerCase();
  if (lang && LOCALE_LANG_TO_COUNTRY[lang]) return LOCALE_LANG_TO_COUNTRY[lang];
  return null;
}

export function detectFromTimezone(tz: string | null | undefined): string | null {
  if (!tz) return null;
  return TIMEZONE_TO_COUNTRY[tz] ?? null;
}

export function buildRegion(country: string, source: LocationSource, city?: string | null): Region {
  const cc = country.toUpperCase();
  return {
    country: cc,
    countryName: COUNTRY_NAMES[cc] ?? cc,
    city: city ?? null,
    currency: COUNTRY_CURRENCY[cc] ?? "USD",
    source,
    confidence:
      source === "user" || source === "gps"
        ? "high"
        : source === "saved" || source === "ip"
          ? "medium"
          : "low",
  };
}

// ---------- Local persistence ----------

type CacheShape = { region: Region; ts: number };

function readCache(): Region | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheShape;
    if (!parsed?.region) return null;
    // R192: a region the person chose does not expire. The 7-day TTL exists to refresh
    // an auto-detected guess, not to throw away a real choice - which is exactly what
    // happened when a user-chosen Kuala Lumpur entry aged out by 52 minutes and the
    // board fell through to a US IP address and opened on New York.
    if (parsed.region.source !== "user" && Date.now() - parsed.ts > TTL_MS) return null;
    return parsed.region;
  } catch {
    return null;
  }
}

function writeCache(region: Region) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ region, ts: Date.now() }));
  } catch {
    /* quota */
  }
}

export function clearRegionCache() {
  if (typeof localStorage !== "undefined") localStorage.removeItem(STORAGE_KEY);
}

// ---------- Resolver ----------

export type ResolveOptions = {
  /** Country saved on the user's profile (from server). */
  userPreferredCountry?: string | null;
  userPreferredCity?: string | null;
  /** Country derived server-side from cf-ipcountry. */
  ipCountry?: string | null;
};

/** Detect known search engine / social preview crawlers so SEO HTML defaults to MYR. */
export function isSearchCrawlerUserAgent(ua: string | null | undefined): boolean {
  if (!ua) return false;
  return /googlebot|bingbot|yandex|baiduspider|duckduckbot|slurp|facebookexternalhit|twitterbot|linkedinbot|applebot|semrushbot|ahrefsbot|gptbot|claudebot|perplexitybot/i.test(
    ua,
  );
}

/**
 * Parse `?country=SG|BN|TH|ID|US|MY|reset` preview override from URL search string
 * so Malaysian operators can test every regional storefront & checkout flow from KL.
 */
export function readCountryOverrideFromSearch(search: string | null | undefined): string | "RESET" | null {
  if (!search) return null;
  try {
    const params = new URLSearchParams(search);
    const raw = (params.get("country") ?? "").trim().toUpperCase();
    if (!raw) return null;
    if (raw === "RESET") return "RESET";
    if (/^[A-Z]{2}$/.test(raw)) return raw;
    return null;
  } catch {
    return null;
  }
}

export function resolveRegion(opts: ResolveOptions = {}): Region {
  // 1. User saved preference always wins.
  if (opts.userPreferredCountry) {
    const r = buildRegion(opts.userPreferredCountry, "user", opts.userPreferredCity);
    writeCache(r);
    return r;
  }

  // 2. Last-selected region from cache.
  const cached = readCache();
  if (cached && (cached.source === "saved" || cached.source === "user")) {
    // Re-tag as "saved" so confidence reflects "remembered choice", not the
    // original "user just picked it" high-confidence signal.
    return buildRegion(cached.country, "saved", cached.city);
  }

  // 3. Timezone before IP. The device's own clock knows where its owner lives; an IP
  // address knows where the traffic egressed, which on a VPN, a carrier route, a hotel
  // network or a cloud browser is somewhere the person has never been. A Malaysian
  // timezone lost to a US IP and the board opened on New York.
  let tz: string | null = null;
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    /* ignore */
  }
  const tzCountry = detectFromTimezone(tz);
  if (tzCountry) return buildRegion(tzCountry, "timezone");

  // 4. Server CF-IPCountry, only when the timezone said nothing (many Malaysian &
  // SEA phones report navigator.language === "en-US", so locale stays below this).
  if (opts.ipCountry) return buildRegion(opts.ipCountry, "ip");

  // 5. Locale fallback.
  const locale = typeof navigator !== "undefined" ? navigator.language : null;
  const localeCountry = detectFromLocale(locale);
  if (localeCountry) return buildRegion(localeCountry, "locale");

  // 6. Default.
  return DEFAULT_REGION;
}

// ---------- React hook ----------

export type UseRegionResult = {
  region: Region;
  setRegion: (country: string, city?: string | null) => void;
  reset: () => void;
};

/**
 * Lightweight client-side region hook.
 *
 * Pass `ipCountry` (resolved by the parent via a server fn) and an optional
 * `userPreferredCountry` (from the signed-in profile) — the hook layers
 * those into the priority chain.
 */
export function useRegion(opts: ResolveOptions = {}): UseRegionResult {
  const [region, setRegionState] = useState<Region>(() => resolveRegion(opts));

  useEffect(() => {
    setRegionState(resolveRegion(opts));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.userPreferredCountry, opts.userPreferredCity, opts.ipCountry]);

  const setRegion = useCallback((country: string, city?: string | null) => {
    const next = buildRegion(country, "user", city ?? null);
    writeCache(next);
    setRegionState(next);
  }, []);

  const reset = useCallback(() => {
    clearRegionCache();
    setRegionState(resolveRegion(opts));
  }, [opts]);

  return { region, setRegion, reset };
}

// ---------- Optional precise GPS ----------

/**
 * Request precise GPS — only call from an explicit user action.
 * Never call on app launch. Resolves null on denial / unavailable.
 */
export function requestPreciseLocation(
  opts: { timeoutMs?: number } = {},
): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(null),
      { timeout: opts.timeoutMs ?? 8000, maximumAge: 5 * 60_000, enableHighAccuracy: false },
    );
  });
}

export function formatCurrency(amountCents: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amountCents / 100);
  } catch {
    return `${currency} ${(amountCents / 100).toFixed(0)}`;
  }
}
