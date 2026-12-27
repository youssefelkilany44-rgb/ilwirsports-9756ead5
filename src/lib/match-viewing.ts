/**
 * Match Centre "Where to Watch" directory — pure types, exact labels and
 * filtering rules shared by the public page, the admin screen and tests.
 *
 * Accuracy/privacy rule: only verified + active entries are public. General
 * broadcaster/channel links are ALWAYS labelled "Visit broadcaster" /
 * "زيارة القناة الرسمية". The "Watch match" / "شاهد المباراة" button is only
 * allowed for a verified live_event entry tied to the specific fixture and
 * the visitor's selected viewing country.
 */
import { matchCentreCompetition, type MatchCentreMatch } from "@/lib/match-centre";

export type MatchViewingLang = "en" | "ar";
export type MatchViewingLinkKind = "channel" | "live_event";

export type MatchViewingEntry = {
  id: string;
  competition_id: string | null;
  country_code: string;
  country_name_en: string;
  country_name_ar: string;
  broadcaster_name_en: string;
  broadcaster_name_ar: string;
  link_kind: MatchViewingLinkKind;
  platform_en: string;
  platform_ar: string;
  url: string;
  match_id: string | null;
  verified: boolean;
  active: boolean;
  last_checked_on: string;
  notes?: string | null;
};

export type MatchViewingCountry = {
  code: string;
  name: { en: string; ar: string };
};

export const MATCH_VIEWING_LABELS = {
  visitBroadcaster: { en: "Visit broadcaster", ar: "زيارة القناة الرسمية" },
  watchMatch: { en: "Watch match", ar: "شاهد المباراة" },
} as const;

export function viewingLinkLabel(
  entry: Pick<MatchViewingEntry, "link_kind">,
  lang: MatchViewingLang,
): string {
  return entry.link_kind === "live_event"
    ? MATCH_VIEWING_LABELS.watchMatch[lang]
    : MATCH_VIEWING_LABELS.visitBroadcaster[lang];
}

export function isPublicViewingEntry(entry: MatchViewingEntry): boolean {
  return entry.active === true && entry.verified === true;
}

export function publishedViewingEntries(
  entries: readonly MatchViewingEntry[],
): MatchViewingEntry[] {
  return entries.filter(isPublicViewingEntry);
}

export function viewingCountriesFor(
  entries: readonly MatchViewingEntry[],
): MatchViewingCountry[] {
  const byCode = new Map<string, MatchViewingCountry>();
  for (const entry of publishedViewingEntries(entries)) {
    const code = entry.country_code.trim().toUpperCase();
    if (!code || byCode.has(code)) continue;
    byCode.set(code, {
      code,
      name: { en: entry.country_name_en, ar: entry.country_name_ar },
    });
  }
  return Array.from(byCode.values()).sort((a, b) =>
    a.name.en.localeCompare(b.name.en),
  );
}

export function viewingEntriesForCountry(
  entries: readonly MatchViewingEntry[],
  countryCode: string,
): MatchViewingEntry[] {
  const code = countryCode.trim().toUpperCase();
  if (!code) return [];
  return publishedViewingEntries(entries)
    .filter((entry) => entry.country_code.trim().toUpperCase() === code)
    .sort((a, b) => {
      if (a.link_kind !== b.link_kind) return a.link_kind === "channel" ? -1 : 1;
      const broadcaster = a.broadcaster_name_en.localeCompare(b.broadcaster_name_en);
      if (broadcaster !== 0) return broadcaster;
      return a.platform_en.localeCompare(b.platform_en);
    });
}

/**
 * Verified live-event links for one fixture and one viewing country.
 * Channel links, unverified rows, inactive rows and finished fixtures are
 * never returned, so they can never produce a "Watch match" button.
 */
export function viewingLiveWatchLinks(
  entries: readonly MatchViewingEntry[],
  match: Pick<MatchCentreMatch, "id" | "competitionId" | "status">,
  countryCode: string,
): MatchViewingEntry[] {
  const code = countryCode.trim().toUpperCase();
  if (!code || match.status !== "upcoming") return [];
  return publishedViewingEntries(entries).filter(
    (entry) =>
      entry.link_kind === "live_event" &&
      entry.country_code.trim().toUpperCase() === code &&
      typeof entry.match_id === "string" &&
      entry.match_id.trim() === match.id &&
      (!entry.competition_id || entry.competition_id === match.competitionId) &&
      isHttpsUrl(entry.url),
  );
}

/**
 * Country entries for the public directory section. General channel rows are
 * always included; a live_event row is included only while it passes the
 * exact same fixture eligibility check as the match-card "Watch match" button
 * (verified + active, selected country, matching upcoming fixture). A stale
 * live_event row for a finished or unknown match is hidden instead of
 * advertising a Watch match link.
 */
export function viewingDirectoryEntriesForCountry(
  entries: readonly MatchViewingEntry[],
  countryCode: string,
  matches: readonly Pick<MatchCentreMatch, "id" | "competitionId" | "status">[],
): MatchViewingEntry[] {
  const code = countryCode.trim().toUpperCase();
  return viewingEntriesForCountry(entries, code).filter((entry) => {
    if (entry.link_kind !== "live_event") return true;
    return matches.some(
      (match) => viewingLiveWatchLinks([entry], match, code).length > 0,
    );
  });
}

export function viewingEntryCompetitionName(
  entry: Pick<MatchViewingEntry, "competition_id">,
  lang: MatchViewingLang,
): string | null {
  if (!entry.competition_id) return null;
  return matchCentreCompetition(entry.competition_id)?.name[lang] ?? null;
}

export function viewingCountryName(
  entry: Pick<MatchViewingEntry, "country_name_en" | "country_name_ar">,
  lang: MatchViewingLang,
): string {
  return lang === "ar" ? entry.country_name_ar : entry.country_name_en;
}

export function viewingBroadcasterName(
  entry: Pick<MatchViewingEntry, "broadcaster_name_en" | "broadcaster_name_ar">,
  lang: MatchViewingLang,
): string {
  return lang === "ar" ? entry.broadcaster_name_ar : entry.broadcaster_name_en;
}

export function viewingPlatformName(
  entry: Pick<MatchViewingEntry, "platform_en" | "platform_ar">,
  lang: MatchViewingLang,
): string {
  return lang === "ar"
    ? entry.platform_ar || entry.platform_en
    : entry.platform_en || entry.platform_ar;
}

export function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

export function formatViewingCheckedDate(
  isoDate: string,
  lang: MatchViewingLang,
): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  try {
    return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
  } catch {
    return isoDate;
  }
}



export const VIEWING_COUNTRY_OPTIONS: readonly MatchViewingCountry[] = [
  { code: "EG", name: { en: "Egypt", ar: "مصر" } },
  { code: "MY", name: { en: "Malaysia", ar: "ماليزيا" } },
  { code: "SG", name: { en: "Singapore", ar: "سنغافورة" } },
  { code: "BN", name: { en: "Brunei", ar: "بروناي" } },
  { code: "TH", name: { en: "Thailand", ar: "تايلاند" } },
  { code: "ID", name: { en: "Indonesia", ar: "إندونيسيا" } },
  { code: "SA", name: { en: "Saudi Arabia", ar: "السعودية" } },
  { code: "AE", name: { en: "United Arab Emirates", ar: "الإمارات العربية المتحدة" } },
  { code: "QA", name: { en: "Qatar", ar: "قطر" } },
  { code: "KW", name: { en: "Kuwait", ar: "الكويت" } },
  { code: "BH", name: { en: "Bahrain", ar: "البحرين" } },
  { code: "OM", name: { en: "Oman", ar: "عُمان" } },
  { code: "JO", name: { en: "Jordan", ar: "الأردن" } },
  { code: "LB", name: { en: "Lebanon", ar: "لبنان" } },
  { code: "SY", name: { en: "Syria", ar: "سوريا" } },
  { code: "IQ", name: { en: "Iraq", ar: "العراق" } },
  { code: "PS", name: { en: "Palestine", ar: "فلسطين" } },
  { code: "SD", name: { en: "Sudan", ar: "السودان" } },
  { code: "YE", name: { en: "Yemen", ar: "اليمن" } },
  { code: "MA", name: { en: "Morocco", ar: "المغرب" } },
  { code: "DZ", name: { en: "Algeria", ar: "الجزائر" } },
  { code: "TN", name: { en: "Tunisia", ar: "تونس" } },
  { code: "LY", name: { en: "Libya", ar: "ليبيا" } },
  { code: "TR", name: { en: "Türkiye", ar: "تركيا" } },
  { code: "GB", name: { en: "United Kingdom", ar: "المملكة المتحدة" } },
  { code: "FR", name: { en: "France", ar: "فرنسا" } },
  { code: "DE", name: { en: "Germany", ar: "ألمانيا" } },
  { code: "ES", name: { en: "Spain", ar: "إسبانيا" } },
  { code: "IT", name: { en: "Italy", ar: "إيطاليا" } },
  { code: "US", name: { en: "United States", ar: "الولايات المتحدة" } },
  { code: "CA", name: { en: "Canada", ar: "كندا" } },
  { code: "BR", name: { en: "Brazil", ar: "البرازيل" } },
  { code: "AU", name: { en: "Australia", ar: "أستراليا" } },
  { code: "NG", name: { en: "Nigeria", ar: "نيجيريا" } },
  { code: "KE", name: { en: "Kenya", ar: "كينيا" } },
  { code: "ZA", name: { en: "South Africa", ar: "جنوب أفريقيا" } },
  { code: "PK", name: { en: "Pakistan", ar: "باكستان" } },
  { code: "IN", name: { en: "India", ar: "الهند" } },
  { code: "BD", name: { en: "Bangladesh", ar: "بنغلاديش" } },
  { code: "PH", name: { en: "Philippines", ar: "الفلبين" } },
  { code: "CN", name: { en: "China", ar: "الصين" } },
  { code: "JP", name: { en: "Japan", ar: "اليابان" } },
];

export function viewingCountryOptions(entries: readonly MatchViewingEntry[]): MatchViewingCountry[] {
  const byCode = new Map<string, MatchViewingCountry>();
  for (const country of VIEWING_COUNTRY_OPTIONS) byCode.set(country.code, country);
  for (const country of viewingCountriesFor(entries)) {
    if (!byCode.has(country.code)) byCode.set(country.code, country);
  }
  return Array.from(byCode.values());
}

const TZ_COUNTRY: Record<string, string> = {
  "Africa/Cairo": "EG", "Asia/Kuala_Lumpur": "MY", "Asia/Singapore": "SG", "Asia/Brunei": "BN",
  "Asia/Bangkok": "TH", "Asia/Jakarta": "ID", "Asia/Riyadh": "SA", "Asia/Dubai": "AE",
  "Asia/Qatar": "QA", "Asia/Kuwait": "KW", "Asia/Bahrain": "BH", "Asia/Muscat": "OM",
  "Asia/Amman": "JO", "Asia/Beirut": "LB", "Asia/Baghdad": "IQ", "Asia/Karachi": "PK",
  "Asia/Kolkata": "IN", "Asia/Shanghai": "CN", "Asia/Tokyo": "JP", "Europe/London": "GB",
  "Europe/Paris": "FR", "Europe/Berlin": "DE", "America/New_York": "US", "America/Chicago": "US",
  "America/Los_Angeles": "US", "America/Toronto": "CA", "Australia/Sydney": "AU",
};

/** Best-effort viewing-country guess from time zone or language. Never Egypt by default. */
export function guessViewingCountryCode(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone && TZ_COUNTRY[zone]) return TZ_COUNTRY[zone];
  } catch { /* noop */ }
  try {
    if (typeof navigator !== "undefined") {
      const region = (navigator.language || "").split("-")[1]?.toUpperCase();
      if (region && /^[A-Z]{2}$/.test(region)) return region;
    }
  } catch { /* noop */ }
  return "";
}

/** Default viewing country: Egypt (ON Sport seed), else the first country. */
export function defaultViewingCountryCode(entries: readonly MatchViewingEntry[]): string {
  const countries = viewingCountriesFor(entries);
  if (countries.length === 0) return "";
  return countries.find((country) => country.code === "EG")?.code ?? countries[0].code;
}
