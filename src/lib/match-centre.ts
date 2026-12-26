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
  /** ISO 8601 UTC kick-off timestamp from the source. */
  kickoffUtc: string;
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
  const rawKickoff =
    text(event.strTimestamp) ??
    (dateEvent ? `${dateEvent}T${strTime ?? "00:00:00"}` : null);
  if (!id || !competitionId || !homeTeam || !awayTeam || !rawKickoff) return null;

  const postponed = (text(event.strPostponed) ?? "").toLowerCase() === "yes";
  if (postponed) return null;

  const kickoffUtc = /(?:Z|[+-]\d{2}:?\d{2})$/.test(rawKickoff)
    ? rawKickoff
    : `${rawKickoff}Z`;
  const kickoffMs = Date.parse(kickoffUtc);
  if (!Number.isFinite(kickoffMs)) return null;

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
      kickoffUtc: new Date(kickoffMs).toISOString(),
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
      kickoffUtc: new Date(kickoffMs).toISOString(),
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
    Date.parse(a.kickoffUtc) - Date.parse(b.kickoffUtc);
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
