/**
 * ILWIR global locale registry.
 *
 * Single source of truth for every market the platform targets. The SEO
 * surfaces (head builders, sitemap, hreflang, JSON-LD, internal links)
 * all read from here so adding a country is a one-place change.
 *
 * Locale code format: `<lang>-<country>` (BCP-47 short form). `lang` is
 * ISO-639-1 lowercase, `country` is ISO-3166-1 alpha-2 uppercase.
 */

export type Lang =
  | "en"
  | "ms"
  | "id"
  | "ar"
  | "tr"
  | "ur"
  | "ja"
  | "zh"
  | "ta"
  | "fr"
  | "de"
  | "es";

export type Country =
  | "MY"
  | "SG"
  | "ID"
  | "BN"
  | "TH"
  | "PH"
  | "VN"
  | "SA"
  | "AE"
  | "EG"
  | "QA"
  | "KW"
  | "BH"
  | "OM"
  | "JO"
  | "MA"
  | "TR"
  | "PK"
  | "GB"
  | "US"
  | "FR"
  | "DE"
  | "AU"
  | "CA"
  | "JP";

export interface Locale {
  /** BCP-47, e.g. `en-MY`. Used in URL prefix and hreflang. */
  code: string;
  lang: Lang;
  country: Country;
  /** Display direction — `rtl` for Arabic, `ltr` otherwise. */
  dir: "ltr" | "rtl";
  /** Open Graph locale, e.g. `en_MY`. */
  ogLocale: string;
  /** ISO-4217 currency the market displays. */
  currency: string;
  /** Human label for switcher UIs. */
  label: string;
  /** Flag emoji. */
  flag: string;
}

export interface CountryProfile {
  country: Country;
  name: string;
  defaultLang: Lang;
  supportedLangs: Lang[];
  currency: string;
  flag: string;
  /** Major cities, lowercase-hyphen slug. Used to seed parameterized routes. */
  cities: string[];
  /** Sports relevant to the market, lowercase slug. */
  sports: string[];
}

// ---------- Country profiles ----------
//
// Cities + sports are intentionally small but representative. The
// parameterized $sportCity routes accept anything from the cartesian
// product of `sports × cities`; this list drives the sitemap and the
// in-app discover suggestions.

export const COUNTRIES: CountryProfile[] = [
  {
    country: "MY",
    name: "Malaysia",
    defaultLang: "en",
    supportedLangs: ["en", "ms"],
    currency: "MYR",
    flag: "🇲🇾",
    cities: [
      "kuala-lumpur",
      "petaling-jaya",
      "subang",
      "shah-alam",
      "mont-kiara",
      "cyberjaya",
      "putrajaya",
      "johor-bahru",
      "penang",
      "ipoh",
      "kuching",
      "kota-kinabalu",
      "malacca",
    ],
    sports: ["futsal", "badminton", "padel", "pickleball", "football", "basketball", "tennis"],
  },
  {
    country: "SG",
    name: "Singapore",
    defaultLang: "en",
    supportedLangs: ["en", "zh", "ms", "ta"],
    currency: "SGD",
    flag: "🇸🇬",
    cities: ["singapore", "jurong", "tampines", "woodlands", "orchard"],
    sports: ["football", "futsal", "badminton", "padel", "pickleball", "basketball", "tennis"],
  },
  {
    country: "ID",
    name: "Indonesia",
    defaultLang: "id",
    supportedLangs: ["id", "en"],
    currency: "IDR",
    flag: "🇮🇩",
    cities: ["jakarta", "bandung", "surabaya", "bali", "yogyakarta", "medan"],
    sports: ["futsal", "badminton", "football", "padel", "basketball", "tennis", "pickleball"],
  },
  {
    country: "AE",
    name: "United Arab Emirates",
    defaultLang: "en",
    supportedLangs: ["en", "ar"],
    currency: "AED",
    flag: "🇦🇪",
    cities: ["dubai", "abu-dhabi", "sharjah", "al-ain"],
    sports: ["padel", "football", "tennis", "basketball", "cricket", "running"],
  },
  {
    country: "SA",
    name: "Saudi Arabia",
    defaultLang: "ar",
    supportedLangs: ["ar", "en"],
    currency: "SAR",
    flag: "🇸🇦",
    cities: ["riyadh", "jeddah", "mecca", "medina", "dammam"],
    sports: ["football", "padel", "basketball", "running", "tennis"],
  },
  {
    country: "TR",
    name: "Türkiye",
    defaultLang: "tr",
    supportedLangs: ["tr", "en"],
    currency: "TRY",
    flag: "🇹🇷",
    cities: ["istanbul", "ankara", "izmir", "antalya", "bursa"],
    sports: ["futbol", "basketbol", "padel", "tenis", "voleybol"],
  },
  {
    country: "EG",
    name: "Egypt",
    defaultLang: "ar",
    supportedLangs: ["ar", "en"],
    currency: "EGP",
    flag: "🇪🇬",
    cities: ["cairo", "alexandria", "giza", "sharm-el-sheikh"],
    sports: ["football", "padel", "squash", "tennis", "basketball"],
  },
  {
    country: "QA",
    name: "Qatar",
    defaultLang: "ar",
    supportedLangs: ["ar", "en"],
    currency: "QAR",
    flag: "🇶🇦",
    cities: ["doha", "al-rayyan", "al-wakrah"],
    sports: ["football", "padel", "tennis", "running"],
  },
  {
    country: "KW",
    name: "Kuwait",
    defaultLang: "ar",
    supportedLangs: ["ar", "en"],
    currency: "KWD",
    flag: "🇰🇼",
    cities: ["kuwait-city", "hawalli", "salmiya"],
    sports: ["football", "padel", "basketball", "tennis"],
  },
  {
    country: "GB",
    name: "United Kingdom",
    defaultLang: "en",
    supportedLangs: ["en"],
    currency: "GBP",
    flag: "🇬🇧",
    cities: ["london", "manchester", "birmingham", "liverpool", "leeds", "glasgow"],
    sports: ["football", "padel", "tennis", "cricket", "rugby", "basketball", "running"],
  },
  {
    country: "US",
    name: "United States",
    defaultLang: "en",
    supportedLangs: ["en", "es"],
    currency: "USD",
    flag: "🇺🇸",
    cities: ["new-york", "los-angeles", "chicago", "houston", "miami", "san-francisco", "dallas"],
    sports: ["basketball", "soccer", "padel", "pickleball", "tennis", "running", "football"],
  },
  {
    country: "JP",
    name: "Japan",
    defaultLang: "ja",
    supportedLangs: ["ja", "en"],
    currency: "JPY",
    flag: "🇯🇵",
    cities: ["tokyo", "osaka", "kyoto", "yokohama", "fukuoka"],
    sports: ["football", "tennis", "basketball", "running", "futsal", "padel"],
  },
  {
    country: "FR",
    name: "France",
    defaultLang: "fr",
    supportedLangs: ["fr", "en"],
    currency: "EUR",
    flag: "🇫🇷",
    cities: ["paris", "lyon", "marseille", "toulouse", "bordeaux"],
    sports: ["football", "padel", "tennis", "basketball", "rugby", "running"],
  },
  {
    country: "DE",
    name: "Germany",
    defaultLang: "de",
    supportedLangs: ["de", "en"],
    currency: "EUR",
    flag: "🇩🇪",
    cities: ["berlin", "munich", "hamburg", "frankfurt", "cologne"],
    sports: ["football", "padel", "tennis", "basketball", "running"],
  },
  {
    country: "AU",
    name: "Australia",
    defaultLang: "en",
    supportedLangs: ["en"],
    currency: "AUD",
    flag: "🇦🇺",
    cities: ["sydney", "melbourne", "brisbane", "perth", "adelaide"],
    sports: ["football", "basketball", "tennis", "padel", "running", "rugby", "cricket"],
  },
  {
    country: "CA",
    name: "Canada",
    defaultLang: "en",
    supportedLangs: ["en", "fr"],
    currency: "CAD",
    flag: "🇨🇦",
    cities: ["toronto", "montreal", "vancouver", "calgary", "ottawa"],
    sports: ["basketball", "soccer", "tennis", "padel", "pickleball", "running"],
  },
  {
    country: "PK",
    name: "Pakistan",
    defaultLang: "ur",
    supportedLangs: ["ur", "en"],
    currency: "PKR",
    flag: "🇵🇰",
    cities: ["karachi", "lahore", "islamabad", "rawalpindi", "peshawar", "multan"],
    sports: ["cricket", "football", "hockey", "squash", "badminton"],
  },
];

const COUNTRY_BY_CODE: Record<string, CountryProfile> = Object.fromEntries(
  COUNTRIES.map((c) => [c.country, c]),
);

// R174: Text-only localization — keep global document layout permanently LTR
// across all markets while preserving localized lang, hreflang, and og:locale.
const LANG_DIR: Partial<Record<Lang, "ltr" | "rtl">> = {
  ar: "ltr",
  ur: "ltr",
};

function buildLocale(country: CountryProfile, lang: Lang): Locale {
  return {
    code: `${lang}-${country.country}`,
    lang,
    country: country.country,
    dir: LANG_DIR[lang] ?? "ltr",
    ogLocale: `${lang}_${country.country}`,
    currency: country.currency,
    label: `${country.name} (${lang.toUpperCase()})`,
    flag: country.flag,
  };
}

/** Full list of every supported locale across every country. */
export const ALL_LOCALES: Locale[] = COUNTRIES.flatMap((c) =>
  c.supportedLangs.map((lang) => buildLocale(c, lang)),
);

const LOCALE_BY_CODE: Record<string, Locale> = Object.fromEntries(
  ALL_LOCALES.map((l) => [l.code.toLowerCase(), l]),
);

/** Canonical default locale — used for legacy redirects and x-default. */
export const DEFAULT_LOCALE: Locale = LOCALE_BY_CODE["en-my"]!;

/** Strict parser. Returns `null` if the segment isn't a supported locale. */
export function parseLocale(raw: string | undefined | null): Locale | null {
  if (!raw) return null;
  const key = raw.toLowerCase();
  return LOCALE_BY_CODE[key] ?? null;
}

/** Locale segment matcher for routing — `en-my`, `ar-AE`, etc. */
export function isLocaleSegment(s: string): boolean {
  return /^[a-z]{2}-[a-z]{2}$/i.test(s) && LOCALE_BY_CODE[s.toLowerCase()] != null;
}

/** All locales of a country — used to build hreflang alternates. */
export function localesForCountry(country: Country): Locale[] {
  const profile = COUNTRY_BY_CODE[country];
  if (!profile) return [];
  return profile.supportedLangs.map((lang) => buildLocale(profile, lang));
}

export function countryProfile(country: Country): CountryProfile | null {
  return COUNTRY_BY_CODE[country] ?? null;
}

/**
 * Negotiate a locale from `navigator.languages` / region store. Falls
 * back to DEFAULT_LOCALE so SSR is always deterministic.
 */
export function negotiateLocale(opts: {
  navLangs?: readonly string[];
  countryHint?: Country | null;
}): Locale {
  const langs = opts.navLangs ?? [];
  const country = opts.countryHint && COUNTRY_BY_CODE[opts.countryHint] ? opts.countryHint : null;

  // 1. Try exact navigator match like "en-MY"
  for (const tag of langs) {
    const hit = LOCALE_BY_CODE[tag.toLowerCase()];
    if (hit) return hit;
  }

  // 2. Country hint + best language for it
  if (country) {
    const profile = COUNTRY_BY_CODE[country];
    for (const tag of langs) {
      const lang = tag.split(/[-_]/)[0].toLowerCase() as Lang;
      if (profile.supportedLangs.includes(lang)) return buildLocale(profile, lang);
    }
    return buildLocale(profile, profile.defaultLang);
  }

  // 3. Language-only match against any market
  for (const tag of langs) {
    const lang = tag.split(/[-_]/)[0].toLowerCase() as Lang;
    const found = ALL_LOCALES.find((l) => l.lang === lang);
    if (found) return found;
  }

  return DEFAULT_LOCALE;
}

/** Build an absolute-path prefix `/en-my` from a Locale. */
export function localePathPrefix(locale: Locale): string {
  return `/${locale.code.toLowerCase()}`;
}
