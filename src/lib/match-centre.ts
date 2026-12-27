/**
 * Match Centre — pure data model, competition list and source mapping for the
 * public /match-centre page.
 *
 * Source: TheSportsDB v1 (public free key by default, overridable through the
 * THESPORTSDB_KEY secret). Only fixtures and finished results are requested
 * and displayed. Live scores are deliberately NOT requested or labelled:
 * TheSportsDB's live-score feed is a paid tier and the site has no confirmed
 * live data feed yet (owner note, 26 Dec 2026).
 *
 * Everything here is third-party, unconfirmed data: the page says so and never
 * presents a match as confirmed against official competition sources.
 */

export type MatchCentreText = { en: string; ar: string };

export type MatchCentreCompetition = {
  /** TheSportsDB league id. */
  id: string;
  name: MatchCentreText;
  country: MatchCentreText;
};

/** Competitions for the Egypt and Africa-first scope. */
export const MATCH_CENTRE_COMPETITIONS: readonly MatchCentreCompetition[] = [
  {
    id: "4829",
    name: { en: "Egyptian Premier League", ar: "الدوري المصري الممتاز" },
    country: { en: "Egypt", ar: "مصر" },
  },
  {
    id: "5185",
    name: { en: "Egypt League Cup", ar: "كأس الرابطة المصرية" },
    country: { en: "Egypt", ar: "مصر" },
  },
  {
    id: "4720",
    name: { en: "CAF Champions League", ar: "دوري أبطال أفريقيا" },
    country: { en: "Africa", ar: "أفريقيا" },
  },
  {
    id: "4496",
    name: { en: "Africa Cup of Nations", ar: "كأس الأمم الأفريقية" },
    country: { en: "Africa", ar: "أفريقيا" },
  },
];

export const MATCH_CENTRE_SOURCE_NAME = "TheSportsDB";

export type MatchCentreStatus = "upcoming" | "finished";

export type MatchCentreMatch = {
  id: string;
  competitionId: string;
  round: string | null;
  homeTeam: string;
  awayTeam: string;
  homeScore: number | null;
  awayScore: number | null;
  /**
   * ISO 8601 UTC kick-off timestamp from the source, or null when the source
   * gave a date but no kick-off time (never invented).
   */
  kickoffUtc: string | null;
  /** YYYY-MM-DD date from the source; used for sorting and date-only display. */
  kickoffDate: string | null;
  venue: string | null;
  status: MatchCentreStatus;
};

export type MatchCentrePayload = {
  /** True when at least one fixture feed answered on the last attempt. */
  ok: boolean;
  source: string;
  /** ISO time of the last successful fetch from the source; null if never. */
  updatedAt: string | null;
  /** True when the last refresh failed and this is the last good data. */
  stale: boolean;
  /** True when some competition feeds failed and this is only what answered. */
  partial: boolean;
  upcoming: MatchCentreMatch[];
  results: MatchCentreMatch[];
};

type RawRecord = Record<string, unknown>;

function text(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function score(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

const FINISHED_STATUSES = new Set(["ft", "aet", "pen", "match finished", "finished"]);
const SCHEDULED_STATUSES = new Set(["ns", "not started", "tbd", "scheduled"]);

/**
 * Normalise one TheSportsDB event into our shape, or null when it must not
 * be shown (in-play, postponed, cancelled, missing fields).
 */
export function normalizeTheSportsDbEvent(raw: unknown): MatchCentreMatch | null {
  if (!raw || typeof raw !== "object") return null;
  const event = raw as RawRecord;
  const id = text(event.idEvent);
  const competitionId = text(event.idLeague);
  const homeTeam = text(event.strHomeTeam);
  const awayTeam = text(event.strAwayTeam);
  const dateEvent = text(event.dateEvent);
  const strTime = text(event.strTime);
  const rawTimestamp = text(event.strTimestamp);

  // Kick-off: use the source timestamp, else date + time. A date with no time
  // stays date-only — never invent a midnight kick-off the source never gave.
  let kickoffUtc: string | null = null;
  const rawKickoff = rawTimestamp ?? (dateEvent && strTime ? `${dateEvent}T${strTime}` : null);
  if (rawKickoff) {
    const withZone = /(?:Z|[+-]\d{2}:?\d{2})$/.test(rawKickoff) ? rawKickoff : `${rawKickoff}Z`;
    const ms = Date.parse(withZone);
    if (Number.isFinite(ms)) kickoffUtc = new Date(ms).toISOString();
  }
  let kickoffDate: string | null = dateEvent;
  if (!kickoffDate && kickoffUtc) kickoffDate = kickoffUtc.slice(0, 10);
  if ((!id || !competitionId || !homeTeam || !awayTeam) || (!kickoffUtc && !kickoffDate)) {
    return null;
  }

  const postponed = (text(event.strPostponed) ?? "").toLowerCase() === "yes";
  if (postponed) return null;

  const status = (text(event.strStatus) ?? "").toLowerCase();
  const homeScore = score(event.intHomeScore);
  const awayScore = score(event.intAwayScore);

  if (FINISHED_STATUSES.has(status) && homeScore !== null && awayScore !== null) {
    return {
      id,
      competitionId,
      round: text(event.intRound),
      homeTeam,
      awayTeam,
      homeScore,
      awayScore,
      kickoffUtc,
      kickoffDate,
      venue: text(event.strVenue),
      status: "finished",
    };
  }

  if (SCHEDULED_STATUSES.has(status) && homeScore === null && awayScore === null) {
    return {
      id,
      competitionId,
      round: text(event.intRound),
      homeTeam,
      awayTeam,
      homeScore: null,
      awayScore: null,
      kickoffUtc,
      kickoffDate,
      venue: text(event.strVenue),
      status: "upcoming",
    };
  }

  // In-play (1H / HT / 2H ...), cancelled, abandoned or anything else is
  // dropped on purpose: there is no confirmed live feed, so nothing here may
  // read as a live score.
  return null;
}

export function extractMatchCentreEvents(json: unknown): MatchCentreMatch[] {
  const events = (json as { events?: unknown } | null)?.events;
  if (!Array.isArray(events)) return [];
  const mapped: MatchCentreMatch[] = [];
  for (const raw of events) {
    const match = normalizeTheSportsDbEvent(raw);
    if (match) mapped.push(match);
  }
  return mapped;
}

function matchSortMs(match: MatchCentreMatch): number {
  const iso = match.kickoffUtc ?? (match.kickoffDate ? `${match.kickoffDate}T00:00:00.000Z` : null);
  if (!iso) return Number.POSITIVE_INFINITY;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
}

export function buildMatchCentreLists(events: MatchCentreMatch[]): {
  upcoming: MatchCentreMatch[];
  results: MatchCentreMatch[];
} {
  const seen = new Set<string>();
  const unique: MatchCentreMatch[] = [];
  for (const match of events) {
    if (seen.has(match.id)) continue;
    seen.add(match.id);
    unique.push(match);
  }
  const byKickoffAsc = (a: MatchCentreMatch, b: MatchCentreMatch) =>
    matchSortMs(a) - matchSortMs(b);
  return {
    upcoming: unique.filter((m) => m.status === "upcoming").sort(byKickoffAsc).slice(0, 24),
    results: unique
      .filter((m) => m.status === "finished")
      .sort((a, b) => byKickoffAsc(b, a))
      .slice(0, 24),
  };
}

export function matchCentreCompetition(id: string): MatchCentreCompetition | null {
  return MATCH_CENTRE_COMPETITIONS.find((competition) => competition.id === id) ?? null;
}

export type MatchCentreDatePreset = "all" | "today" | "tomorrow" | "next7" | "next30" | "last7" | "last30";
export type MatchCentreFilters = { competitionId?: string; query?: string; datePreset?: MatchCentreDatePreset };

/** Familiar Arabic club names for the Egypt/Africa feeds. English stays visible and searchable. */
export const MATCH_TEAM_NAMES_AR: Readonly<Record<string, string>> = {
  "al ahly": "الأهلي",
  "al ahly sc": "الأهلي",
  "zamalek": "الزمالك",
  "zamalek sc": "الزمالك",
  "pyramids": "بيراميدز",
  "pyramids fc": "بيراميدز",
  "enppi": "إنبي",
  "national bank": "البنك الأهلي",
  "national bank of egypt": "البنك الأهلي",
  "nbe": "البنك الأهلي",
  "ceramica cleopatra": "سيراميكا كليوباترا",
  "ismaily": "الإسماعيلي",
  "al masry": "المصري",
  "al ittihad alexandria": "الاتحاد السكندري",
  "tala'ea el gaish": "طلائع الجيش",
  "el gouna": "الجونة",
  "modern future": "مودرن فيوتشر",
  "zed fc": "زد",
  "smouha": "سموحة",
  "pharco": "فاركو",
  "baladiyat el mahalla": "بلدية المحلة",
  "al mokawloon": "المقاولون العرب",
  "ghazl el mahalla": "غزل المحلة",
  "el dakhleya": "الداخلية",
  "aswan sc": "أسوان",
  "mc alger": "مولودية الجزائر",
  "club africain": "النادي الإفريقي",
  "es tunis": "الترجي التونسي",
  "etoile du sahel": "النجم الساحلي",
  "cr belouizdad": "شباب بلوزداد",
  "nouadhibou": "نواذيبو",
  "asec mimosas": "أسيك ميموزا",
  "mamelodi sundowns": "صن داونز",
  "tp mazembe": "تي بي مازيمبي",
  "raja casablanca": "الرجاء",
  "wydad casablanca": "الوداد",
  "al hilal": "الهلال",
  "al merrikh": "المريخ",
  "cs sfaxien": "النادي الصفاقسي",
  "rs berkane": "نهضة بركان",
};

export function matchTeamNameAr(name: string): string | null {
  const key = String(name ?? "").toLowerCase().replace(/[.'’]/g, "").replace(/\s+/g, " ").trim();
  return MATCH_TEAM_NAMES_AR[key] ?? null;
}

export function normalizeMatchSearch(value: string): string {
  return String(value ?? "").toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/\s+/g, " ").trim();
}

function localDayKey(ms: number, timeZone?: string): string {
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  } catch { return date.toISOString().slice(0, 10); }
}
function matchDayKey(m: MatchCentreMatch, timeZone?: string): string {
  if (m.kickoffUtc) { const ms = Date.parse(m.kickoffUtc); if (Number.isFinite(ms)) return localDayKey(ms, timeZone); }
  return m.kickoffDate ?? "";
}
function dayNumber(key: string): number | null {
  const [y, m, d] = key.split("-").map(Number);
  if (!y || !m || !d) return null;
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function filterMatchCentreMatches(
  matches: readonly MatchCentreMatch[], filters: MatchCentreFilters,
  nowMs: number = Date.now(), timeZone?: string,
): MatchCentreMatch[] {
  const competitionId = (filters.competitionId ?? "").trim();
  const query = normalizeMatchSearch(filters.query ?? "");
  const preset = filters.datePreset ?? "all";
  const todayDay = dayNumber(localDayKey(nowMs, timeZone));
  return matches.filter((m) => {
    if (competitionId && m.competitionId !== competitionId) return false;
    if (query) {
      const comp = matchCentreCompetition(m.competitionId);
      const hay = normalizeMatchSearch([m.homeTeam, m.awayTeam, matchTeamNameAr(m.homeTeam) ?? "",
        matchTeamNameAr(m.awayTeam) ?? "", comp?.name.en ?? "", comp?.name.ar ?? "",
        m.round ?? "", m.venue ?? "", m.id].join(" "));
      if (!hay.includes(query)) return false;
    }
    if (preset !== "all") {
      const md = dayNumber(matchDayKey(m, timeZone));
      if (md === null || todayDay === null) return false;
      const diff = md - todayDay;
      if (preset === "today" && diff !== 0) return false;
      if (preset === "tomorrow" && diff !== 1) return false;
      if (preset === "next7" && (diff < 0 || diff > 7)) return false;
      if (preset === "next30" && (diff < 0 || diff > 30)) return false;
      if (preset === "last7" && (diff > 0 || diff < -7)) return false;
      if (preset === "last30" && (diff > 0 || diff < -30)) return false;
    }
    return true;
  });
}

