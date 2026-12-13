// Pure helpers for venue picking — used in components AND unit tests.
// Keep DOM/server free.

export type VenuePrecision = "exact" | "approximate" | "area";

export type VenueRow = {
  id: string;
  name: string;
  slug: string;
  address: string | null;
  city: string | null;
  state: string | null;
  country?: string | null;
  lat: number | null;
  lng: number | null;
  indoor: boolean;
  popularity_score: number;
  image_url: string | null;
  source: "seed" | "host";
  sport_slugs: string[];
  /** Distance in km from caller geo, when provided. */
  distance_km?: number | null;
  /** Premium custom-venue metadata (Phase 3). */
  nickname?: string | null;
  is_private?: boolean | null;
  photo_url?: string | null;
  precision?: VenuePrecision | null;
  area_label?: string | null;
  is_favorite?: boolean | null;
  created_by?: string | null;
  /** Curated flag set in DB — top-popularity seed venues. */
  featured?: boolean | null;
  /** Curated, trusted venue (manually verified). */
  verified?: boolean | null;
  /** Aggregated real activity for this venue. Set by the picker after
   *  `getVenueActivityCountsFn` resolves; absent on a fresh fetch. */
  session_count?: number;
  booking_count?: number;
  attendance_count?: number;
  favorite_count?: number;
  /** Sessions hosted in the last 7 days — drives "Trending this week". */
  recent_session_count?: number;
  /** Hosts who have run >1 session here — drives Host favourites bucket. */
  repeat_host_count?: number;
};

export type VenueActivitySignals = Pick<
  VenueRow,
  | "session_count"
  | "booking_count"
  | "attendance_count"
  | "favorite_count"
  | "recent_session_count"
  | "repeat_host_count"
>;

/** Composite activity signal blending sessions, attendance, favourites and host loyalty. */
export function venueActivityScore(v: VenueActivitySignals): number {
  return (
    (v.session_count ?? 0) * 2 +
    (v.booking_count ?? 0) +
    (v.attendance_count ?? 0) * 2 +
    (v.favorite_count ?? 0) * 3 +
    (v.repeat_host_count ?? 0) * 2
  );
}

export type VenueBadgeKind =
  | "trending"
  | "popular"
  | "featured"
  | "community"
  | "host"
  | "verified"
  | null;

/**
 * Phase 5 — Trending decay tuning. `recent_session_count` is computed
 * server-side over a rolling 7-day window so "Trending This Week" decays
 * naturally. The thresholds below are the only knobs we tune client-side.
 */
export const VENUE_BADGE_THRESHOLDS = {
  TRENDING_RECENT_SESSIONS: 2,
  COMMUNITY_FAVORITES: 5,
  POPULAR_SESSIONS: 8,
  POPULAR_SCORE: 90,
  FEATURED_SCORE: 80,
  FEATURED_ACTIVITY: 6,
  HOST_REPEAT: 2,
} as const;

/**
 * Classify a venue into a single best badge for display on session cards and
 * venue rows. Curated `featured` flag wins so editorial picks always read as
 * "Featured" instead of being masked by transient activity.
 */
export function classifyVenueBadge(
  v: Pick<VenueRow, "popularity_score" | "source"> &
    Partial<Pick<VenueRow, "featured" | "verified">> &
    VenueActivitySignals,
): VenueBadgeKind {
  const T = VENUE_BADGE_THRESHOLDS;
  if (v.featured === true) return "featured";
  if ((v.recent_session_count ?? 0) >= T.TRENDING_RECENT_SESSIONS) return "trending";
  if ((v.favorite_count ?? 0) >= T.COMMUNITY_FAVORITES) return "community";
  if ((v.session_count ?? 0) >= T.POPULAR_SESSIONS || (v.popularity_score ?? 0) >= T.POPULAR_SCORE)
    return "popular";
  if ((v.popularity_score ?? 0) >= T.FEATURED_SCORE || venueActivityScore(v) >= T.FEATURED_ACTIVITY)
    return "featured";
  if ((v.repeat_host_count ?? 0) >= T.HOST_REPEAT || v.source === "host") return "host";
  if (v.verified === true) return "verified";
  return null;
}

export function venueBadgeLabel(b: VenueBadgeKind): string | null {
  switch (b) {
    case "trending":
      return "Trending";
    case "popular":
      return "Most Popular";
    case "featured":
      return "Featured";
    case "community":
      return "Community Pick";
    case "host":
      return "Host Favourite";
    case "verified":
      return "Verified";
    default:
      return null;
  }
}

export type RecentVenue = {
  id: string;
  name: string;
  city: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  sport_slugs: string[];
  saved_at: number;
};

const RECENT_KEY = "ilwir.venues.recent.v1";
const RECENT_QUERY_KEY = "ilwir.venues.recent_queries.v1";
const RECENT_CAP = 5;
const RECENT_QUERY_CAP = 6;

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const toRad = (n: number) => (n * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const x = Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(x));
}

/** Strict sport filter — never returns a venue that doesn't list this sport. */
export function filterVenuesForSport(rows: VenueRow[], sportSlug: string | null | undefined) {
  if (!sportSlug) return rows;
  const s = sportSlug.toLowerCase();
  return rows.filter((v) => v.sport_slugs.includes(s));
}

/**
 * Token match across name + city + state + address + sport tags.
 *
 * A host types "padang bola sepak" as a description of what they want, not as a string that
 * occurs in a venue name - "Padang Merbok" contains "padang" and neither "bola" nor "sepak".
 * So a venue matches when ANY token appears in its haystack, and the results are ordered by how
 * many tokens matched. The first version of this fix required every token and still returned an
 * empty list for the owner's own query, which is why the acceptance test exists: a one-token
 * query behaves exactly as it always did, because one token is the same rule either way.
 */
export function searchVenues(rows: VenueRow[], query: string) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return rows;
  const scored = rows.map((v, i) => {
    const hay = [v.name, v.city ?? "", v.state ?? "", v.address ?? "", ...v.sport_slugs]
      .join(" ")
      .toLowerCase();
    let hits = 0;
    for (const tok of tokens) if (hay.includes(tok)) hits += 1;
    return { v, i, hits };
  });
  return scored
    .filter((m) => m.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.i - b.i)
    .map((m) => m.v);
}

/**
 * Sort: distance asc when geo (with activity score as tiebreaker).
 * Without geo, sort by real activity (session_count*2 + booking_count) desc,
 * then popularity_score, then name. Activity is the primary signal whenever
 * the picker has hydrated counts via getVenueActivityCountsFn.
 */
export function rankVenues(rows: VenueRow[], geo: { lat: number; lng: number } | null): VenueRow[] {
  const enriched = rows.map((v) => {
    if (geo && v.lat != null && v.lng != null) {
      return { ...v, distance_km: haversineKm(geo, { lat: v.lat, lng: v.lng }) };
    }
    return { ...v, distance_km: null as number | null };
  });
  if (geo) {
    return enriched.sort((a, b) => {
      const da = a.distance_km ?? Number.POSITIVE_INFINITY;
      const db = b.distance_km ?? Number.POSITIVE_INFINITY;
      if (da !== db) return da - db;
      const act = venueActivityScore(b) - venueActivityScore(a);
      if (act !== 0) return act;
      return (b.popularity_score ?? 0) - (a.popularity_score ?? 0);
    });
  }
  return enriched.sort((a, b) => {
    const act = venueActivityScore(b) - venueActivityScore(a);
    if (act !== 0) return act;
    const pop = (b.popularity_score ?? 0) - (a.popularity_score ?? 0);
    if (pop !== 0) return pop;
    return a.name.localeCompare(b.name);
  });
}

export function isVenueCompatibleWithSport(
  v: { sport_slugs: string[] } | null | undefined,
  sportSlug: string | null | undefined,
) {
  if (!v || !sportSlug) return false;
  return v.sport_slugs.includes(sportSlug.toLowerCase());
}

// ───────── Recents (localStorage) ─────────

export function loadRecentVenues(): RecentVenue[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v: any) => v && typeof v.id === "string").slice(0, RECENT_CAP);
  } catch {
    return [];
  }
}

export function pushRecentVenue(v: RecentVenue, current?: RecentVenue[]): RecentVenue[] {
  const existing = current ?? loadRecentVenues();
  const next = [{ ...v, saved_at: Date.now() }, ...existing.filter((x) => x.id !== v.id)].slice(
    0,
    RECENT_CAP,
  );
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {}
  }
  return next;
}

export function getRecentsForSport(
  recents: RecentVenue[],
  sportSlug: string | null | undefined,
): RecentVenue[] {
  if (!sportSlug) return recents;
  const s = sportSlug.toLowerCase();
  return recents.filter((v) => v.sport_slugs.includes(s));
}

// ───────── Recent search queries (localStorage) ─────────

export function loadRecentQueries(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_QUERY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((s: unknown) => typeof s === "string" && s.trim().length > 0)
      .slice(0, RECENT_QUERY_CAP);
  } catch {
    return [];
  }
}

export function pushRecentQuery(q: string, current?: string[]): string[] {
  const clean = q.trim();
  if (clean.length < 2) return current ?? loadRecentQueries();
  const existing = current ?? loadRecentQueries();
  const next = [clean, ...existing.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(
    0,
    RECENT_QUERY_CAP,
  );
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(RECENT_QUERY_KEY, JSON.stringify(next));
    } catch {}
  }
  return next;
}

export function clearRecentQueries(): string[] {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(RECENT_QUERY_KEY);
    } catch {}
  }
  return [];
}

export function formatDistance(km: number | null | undefined) {
  if (km == null || !Number.isFinite(km)) return null;
  if (km < 1) return `${Math.round(km * 1000)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

/**
 * Rough drive-time estimate. Urban (<15km) assumes 30km/h, longer trips
 * 50km/h — close enough for an at-a-glance hint, no routing API needed.
 */
export function formatDriveTime(km: number | null | undefined): string | null {
  if (km == null || !Number.isFinite(km) || km <= 0) return null;
  const avgKmh = km < 15 ? 30 : 50;
  const mins = Math.max(1, Math.round((km / avgKmh) * 60));
  if (mins < 60) return `${mins} min drive`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h} h drive` : `${h} h ${m} min drive`;
}

/** Progressive-radius ladder used across nearby discovery surfaces. */
export const VENUE_RADIUS_LADDER_KM = [15, 25, 50, 100] as const;

/**
 * Pick the tightest radius from the ladder that yields >= minResults rows.
 * Returns the radius actually used and whether it expanded past the start.
 */
export function pickProgressiveRadius<T extends { distance_km?: number | null }>(
  rows: T[],
  startKm = 15,
  minResults = 1,
): { radiusKm: number; expanded: boolean; rows: T[] } {
  const ladder = VENUE_RADIUS_LADDER_KM.filter((r) => r >= startKm);
  if (ladder[0] !== startKm) (ladder as number[]).unshift(startKm);
  for (const r of ladder) {
    const matched = rows.filter((v) => v.distance_km != null && v.distance_km <= r);
    if (matched.length >= minResults) {
      return { radiusKm: r, expanded: r > startKm, rows: matched };
    }
  }
  return { radiusKm: ladder[ladder.length - 1], expanded: true, rows: [] };
}
