/**
 * Sport-agnostic SEO taxonomy.
 *
 * Single source of truth for the sports + countries ILWIR generates
 * SEO content for. Phase-3 content clusters (sport hubs, sport×city
 * hubs, articles, internal-linking quadrants) all read from here so
 * adding a new sport or country is a one-line change.
 *
 * Pages must still be content-gated: never advertise a hub URL in
 * sitemaps unless there is real content (clubs / sessions / article)
 * backing it. Helpers in this file only build paths — the gating
 * lives in the loader that mounts the page.
 */

export interface SportDef {
  slug: string;
  name: string;
  category: "team" | "racquet" | "individual" | "endurance" | "combat" | "water" | "esports";
  synonyms?: string[];
}

export interface CountryDef {
  code: string; // ISO 3166-1 alpha-2, lowercase
  name: string;
  locale: string; // primary BCP-47 locale for SEO copy
  currency: string;
  primaryCities: string[];
}

export const SPORTS: ReadonlyArray<SportDef> = [
  { slug: "football", name: "Football", category: "team", synonyms: ["soccer"] },
  { slug: "futsal", name: "Futsal", category: "team" },
  { slug: "basketball", name: "Basketball", category: "team" },
  { slug: "badminton", name: "Badminton", category: "racquet" },
  { slug: "volleyball", name: "Volleyball", category: "team" },
  { slug: "running", name: "Running", category: "endurance" },
  { slug: "cycling", name: "Cycling", category: "endurance" },
  { slug: "tennis", name: "Tennis", category: "racquet" },
  { slug: "padel", name: "Padel", category: "racquet" },
  { slug: "pickleball", name: "Pickleball", category: "racquet" },
  { slug: "cricket", name: "Cricket", category: "team" },
  { slug: "rugby", name: "Rugby", category: "team" },
  { slug: "swimming", name: "Swimming", category: "water" },
  {
    slug: "martial-arts",
    name: "Martial Arts",
    category: "combat",
    synonyms: ["mma", "bjj", "karate", "muay-thai"],
  },
  { slug: "fitness", name: "Fitness", category: "individual", synonyms: ["gym", "crossfit"] },
  { slug: "athletics", name: "Athletics", category: "endurance", synonyms: ["track-and-field"] },
  { slug: "hiking", name: "Hiking", category: "endurance" },
  { slug: "esports", name: "Esports", category: "esports" },
] as const;

export const COUNTRIES: ReadonlyArray<CountryDef> = [
  {
    code: "my",
    name: "Malaysia",
    locale: "en-MY",
    currency: "MYR",
    primaryCities: ["Kuala Lumpur", "Selangor", "Johor Bahru", "Penang", "Petaling Jaya", "Subang"],
  },
  { code: "sg", name: "Singapore", locale: "en-SG", currency: "SGD", primaryCities: ["Singapore"] },
  {
    code: "id",
    name: "Indonesia",
    locale: "id-ID",
    currency: "IDR",
    primaryCities: ["Jakarta", "Surabaya", "Bandung", "Bali"],
  },
  {
    code: "th",
    name: "Thailand",
    locale: "th-TH",
    currency: "THB",
    primaryCities: ["Bangkok", "Chiang Mai", "Phuket"],
  },
  {
    code: "vn",
    name: "Vietnam",
    locale: "vi-VN",
    currency: "VND",
    primaryCities: ["Ho Chi Minh City", "Hanoi", "Da Nang"],
  },
  {
    code: "ph",
    name: "Philippines",
    locale: "en-PH",
    currency: "PHP",
    primaryCities: ["Manila", "Cebu", "Davao"],
  },
  {
    code: "bn",
    name: "Brunei",
    locale: "en-BN",
    currency: "BND",
    primaryCities: ["Bandar Seri Begawan"],
  },
  {
    code: "ae",
    name: "United Arab Emirates",
    locale: "en-AE",
    currency: "AED",
    primaryCities: ["Dubai", "Abu Dhabi", "Sharjah"],
  },
  {
    code: "sa",
    name: "Saudi Arabia",
    locale: "en-SA",
    currency: "SAR",
    primaryCities: ["Riyadh", "Jeddah", "Dammam"],
  },
  { code: "qa", name: "Qatar", locale: "en-QA", currency: "QAR", primaryCities: ["Doha"] },
  { code: "kw", name: "Kuwait", locale: "en-KW", currency: "KWD", primaryCities: ["Kuwait City"] },
  { code: "om", name: "Oman", locale: "en-OM", currency: "OMR", primaryCities: ["Muscat"] },
  {
    code: "eg",
    name: "Egypt",
    locale: "ar-EG",
    currency: "EGP",
    primaryCities: ["Cairo", "Alexandria", "Giza"],
  },
  {
    code: "tr",
    name: "Turkey",
    locale: "tr-TR",
    currency: "TRY",
    primaryCities: ["Istanbul", "Ankara", "Izmir"],
  },
  {
    code: "gb",
    name: "United Kingdom",
    locale: "en-GB",
    currency: "GBP",
    primaryCities: ["London", "Manchester", "Birmingham"],
  },
  {
    code: "us",
    name: "United States",
    locale: "en-US",
    currency: "USD",
    primaryCities: ["New York", "Los Angeles", "Chicago", "Houston"],
  },
  {
    code: "ca",
    name: "Canada",
    locale: "en-CA",
    currency: "CAD",
    primaryCities: ["Toronto", "Vancouver", "Montreal"],
  },
  {
    code: "au",
    name: "Australia",
    locale: "en-AU",
    currency: "AUD",
    primaryCities: ["Sydney", "Melbourne", "Brisbane"],
  },
  {
    code: "de",
    name: "Germany",
    locale: "de-DE",
    currency: "EUR",
    primaryCities: ["Berlin", "Munich", "Hamburg"],
  },
  {
    code: "fr",
    name: "France",
    locale: "fr-FR",
    currency: "EUR",
    primaryCities: ["Paris", "Marseille", "Lyon"],
  },
] as const;

const SPORT_BY_SLUG = new Map(SPORTS.map((s) => [s.slug, s]));
const COUNTRY_BY_CODE = new Map(COUNTRIES.map((c) => [c.code, c]));

export function getSport(slug: string): SportDef | undefined {
  return SPORT_BY_SLUG.get(slug.toLowerCase());
}

export function getCountry(code: string): CountryDef | undefined {
  return COUNTRY_BY_CODE.get(code.toLowerCase());
}

/** Slugify a free-text city for URLs. Idempotent on already-slugged input. */
export function citySlug(city: string): string {
  return city
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Canonical hub path for a sport × country.
 *
 * Malaysia keeps its existing flat URLs (`/football-malaysia`) to
 * preserve backlinks; everywhere else uses the scalable
 * `/sports/{sport}/{country}` shape.
 */
export function sportHubPath(sportSlug: string, countryCode = "my"): string | null {
  const sport = getSport(sportSlug);
  const country = getCountry(countryCode);
  if (!sport || !country) return null;
  if (country.code === "my") return `/${sport.slug}-malaysia`;
  return `/sports/${sport.slug}/${country.code}`;
}

/** Canonical sport × city path. Malaysia keeps the legacy flat shape. */
export function sportCityPath(sportSlug: string, city: string, countryCode = "my"): string | null {
  const sport = getSport(sportSlug);
  const country = getCountry(countryCode);
  if (!sport || !country) return null;
  const slug = citySlug(city);
  if (!slug) return null;
  if (country.code === "my") return `/${sport.slug}-${slug}`;
  return `/sports/${sport.slug}/${country.code}/${slug}`;
}

/** Best-effort country lookup from a city/region string (Phase-3 scaffold). */
export function inferCountryFromCity(city: string | null | undefined): CountryDef | null {
  if (!city) return null;
  const lc = city.toLowerCase();
  for (const c of COUNTRIES) {
    if (c.primaryCities.some((pc) => lc.includes(pc.toLowerCase()))) return c;
  }
  return null;
}
