/**
 * Region & locale smart detection — strictly for localization.
 *
 * Decoupled from GPS / discovery. We never read geolocation here; this only
 * looks at deterministic device hints (timezone → country, navigator.language,
 * SIM via Intl, IP country via cloudflare /cdn-cgi/trace when available).
 *
 * The chosen region is persisted in localStorage and exposed via a zustand
 * store mirroring the LanguageSettings pattern.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";

export const REGIONS = [
  "MY",
  "ID",
  "SG",
  "BN",
  "TH",
  "PH",
  "VN",
  "SA",
  "AE",
  "EG",
  "QA",
  "KW",
  "BH",
  "OM",
  "JO",
  "MA",
  "TR",
  "PK",
  "GB",
  "US",
  "FR",
  "DE",
  "AU",
  "CA",
] as const;
export type Region = (typeof REGIONS)[number];

export const REGION_META: Record<
  Region,
  { name: string; native: string; flag: string; currency: string; tz: string[] }
> = {
  MY: {
    name: "Malaysia",
    native: "Malaysia",
    flag: "🇲🇾",
    currency: "MYR",
    tz: ["Asia/Kuala_Lumpur", "Asia/Kuching"],
  },
  ID: {
    name: "Indonesia",
    native: "Indonesia",
    flag: "🇮🇩",
    currency: "IDR",
    tz: ["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura"],
  },
  SG: {
    name: "Singapore",
    native: "Singapore",
    flag: "🇸🇬",
    currency: "SGD",
    tz: ["Asia/Singapore"],
  },
  BN: { name: "Brunei", native: "Brunei", flag: "🇧🇳", currency: "BND", tz: ["Asia/Brunei"] },
  TH: { name: "Thailand", native: "ประเทศไทย", flag: "🇹🇭", currency: "THB", tz: ["Asia/Bangkok"] },
  PH: {
    name: "Philippines",
    native: "Pilipinas",
    flag: "🇵🇭",
    currency: "PHP",
    tz: ["Asia/Manila"],
  },
  VN: {
    name: "Vietnam",
    native: "Việt Nam",
    flag: "🇻🇳",
    currency: "VND",
    tz: ["Asia/Ho_Chi_Minh"],
  },
  SA: {
    name: "Saudi Arabia",
    native: "السعودية",
    flag: "🇸🇦",
    currency: "SAR",
    tz: ["Asia/Riyadh"],
  },
  AE: { name: "UAE", native: "الإمارات", flag: "🇦🇪", currency: "AED", tz: ["Asia/Dubai"] },
  EG: { name: "Egypt", native: "مصر", flag: "🇪🇬", currency: "EGP", tz: ["Africa/Cairo"] },
  QA: { name: "Qatar", native: "قطر", flag: "🇶🇦", currency: "QAR", tz: ["Asia/Qatar"] },
  KW: { name: "Kuwait", native: "الكويت", flag: "🇰🇼", currency: "KWD", tz: ["Asia/Kuwait"] },
  BH: { name: "Bahrain", native: "البحرين", flag: "🇧🇭", currency: "BHD", tz: ["Asia/Bahrain"] },
  OM: { name: "Oman", native: "عُمان", flag: "🇴🇲", currency: "OMR", tz: ["Asia/Muscat"] },
  JO: { name: "Jordan", native: "الأردن", flag: "🇯🇴", currency: "JOD", tz: ["Asia/Amman"] },
  MA: { name: "Morocco", native: "المغرب", flag: "🇲🇦", currency: "MAD", tz: ["Africa/Casablanca"] },
  TR: { name: "Türkiye", native: "Türkiye", flag: "🇹🇷", currency: "TRY", tz: ["Europe/Istanbul"] },
  PK: { name: "Pakistan", native: "پاکستان", flag: "🇵🇰", currency: "PKR", tz: ["Asia/Karachi"] },
  GB: {
    name: "United Kingdom",
    native: "United Kingdom",
    flag: "🇬🇧",
    currency: "GBP",
    tz: ["Europe/London"],
  },
  US: {
    name: "United States",
    native: "United States",
    flag: "🇺🇸",
    currency: "USD",
    tz: ["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles"],
  },
  FR: { name: "France", native: "France", flag: "🇫🇷", currency: "EUR", tz: ["Europe/Paris"] },
  DE: {
    name: "Germany",
    native: "Deutschland",
    flag: "🇩🇪",
    currency: "EUR",
    tz: ["Europe/Berlin"],
  },
  AU: {
    name: "Australia",
    native: "Australia",
    flag: "🇦🇺",
    currency: "AUD",
    tz: ["Australia/Sydney", "Australia/Melbourne", "Australia/Perth"],
  },
  CA: {
    name: "Canada",
    native: "Canada",
    flag: "🇨🇦",
    currency: "CAD",
    tz: ["America/Toronto", "America/Vancouver"],
  },
};

// Reverse: timezone → region.
const TZ_TO_REGION: Record<string, Region> = (() => {
  const out: Record<string, Region> = {};
  (Object.keys(REGION_META) as Region[]).forEach((r) => {
    REGION_META[r].tz.forEach((tz) => {
      out[tz] = r;
    });
  });
  return out;
})();

// Locale country suffix → region (only when present).
function regionFromLocale(navLang?: string | null): Region | null {
  if (!navLang) return null;
  const m = navLang.match(/[-_]([A-Za-z]{2})$/);
  if (!m) return null;
  const code = m[1].toUpperCase() as Region;
  return (REGIONS as readonly string[]).includes(code) ? code : null;
}

function regionFromTimezone(timeZone?: string | null): Region | null {
  if (typeof Intl === "undefined") return null;
  try {
    const tz = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    return TZ_TO_REGION[tz] ?? null;
  } catch {
    return null;
  }
}

/**
 * Pure-ish inference: synchronous best-guess from locale + timezone.
 * Never touches the network. Used immediately on mount.
 */
export function inferRegionSync(navLang?: string | null, timeZone?: string | null): Region | null {
  return (
    regionFromTimezone(timeZone) ??
    regionFromLocale(navLang ?? (typeof navigator !== "undefined" ? navigator.language : null))
  );
}

/**
 * Best-effort async refinement using Cloudflare's edge trace (no API key,
 * no PII beyond a 2-letter country). Falls back to sync inference silently.
 */
export async function inferRegionFromIp(): Promise<Region | null> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch("https://www.cloudflare.com/cdn-cgi/trace", {
      signal: ctrl.signal,
      cache: "no-store",
    });
    clearTimeout(t);
    if (!res.ok) return null;
    const text = await res.text();
    const loc = text
      .split("\n")
      .find((l) => l.startsWith("loc="))
      ?.slice(4)
      ?.toUpperCase();
    if (loc && (REGIONS as readonly string[]).includes(loc)) return loc as Region;
    return null;
  } catch {
    return null;
  }
}

interface RegionState {
  region: Region | null;
  source: "manual" | "auto" | null;
  setRegion: (r: Region, source?: "manual" | "auto") => void;
  clear: () => void;
}

export const useRegionStore = create<RegionState>()(
  persist(
    (set) => ({
      region: null,
      source: null,
      setRegion: (region, source = "manual") => set({ region, source }),
      clear: () => set({ region: null, source: null }),
    }),
    { name: "ilwir.region" },
  ),
);
