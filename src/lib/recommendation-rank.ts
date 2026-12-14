/**
 * Local ranking for the home tab's recommendation rail.
 *
 * Runs when the AI path is off (the default). It uses the same ordering rules
 * the model's prompt states, in the same order of importance - sport affinity,
 * time-band match, distance, friends joined, urgency from spots left, skill -
 * so turning the AI off changes the wording of the captions and not who gets
 * recommended. Captions come from `deterministicReason`, the same builder that
 * already replaces AI captions that fail validation.
 *
 * Pure and synchronous: no network, no database, no clock beyond the fields the
 * caller already computed.
 */
import {
  deterministicReason,
  type DistanceBucket,
  type SessionFacts,
  type TimeBand,
} from "@/lib/recommendation-text";

export type RankCandidate = {
  id: string;
  title?: string | null;
  sport?: string | null;
  start_at: string;
  venue?: string | null;
  distance_km?: number | null;
  spots_left?: number | null;
  capacity?: number | null;
  min_skill?: string | null;
  friends_joined?: number | null;
  weekday?: string | null;
  time_band?: string | null;
  is_today?: boolean | null;
  is_tomorrow?: boolean | null;
  distance_bucket?: string | null;
};

export type RankSignals = {
  /** Sports the caller has joined before, most recent first. */
  joinedSports?: string[];
  /** Sports the caller has viewed before, most recent first. */
  viewedSports?: string[];
  preferredTimeBands?: string[];
  skillLevel?: string | null;
};

const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();

function sportScore(sport: string | null | undefined, signals: RankSignals): number {
  const s = norm(sport);
  if (!s) return 0;
  const joined = (signals.joinedSports ?? []).map(norm);
  if (joined.includes(s)) return 40;
  const viewed = (signals.viewedSports ?? []).map(norm);
  if (viewed.includes(s)) return 18;
  return 0;
}

function timeBandScore(band: string | null | undefined, signals: RankSignals): number {
  const b = norm(band);
  if (!b) return 0;
  return (signals.preferredTimeBands ?? []).map(norm).includes(b) ? 20 : 0;
}

function distanceScore(c: RankCandidate): number {
  const bucket = norm(c.distance_bucket);
  const bucketPoints = bucket === "close" ? 15 : bucket === "nearby" ? 8 : 0;
  // Continuous tiebreak so "2 km" still beats "9 km" inside the same bucket.
  const km = typeof c.distance_km === "number" ? Math.max(0, c.distance_km) : null;
  const proximity = km == null ? 0 : Math.max(0, 5 - km / 5);
  return bucketPoints + proximity;
}

function friendsScore(c: RankCandidate): number {
  const n = typeof c.friends_joined === "number" ? c.friends_joined : 0;
  return Math.min(18, Math.max(0, n) * 6);
}

function urgencyScore(c: RankCandidate): number {
  const left = typeof c.spots_left === "number" ? c.spots_left : null;
  if (left == null) return 0;
  if (left <= 0) return 0;
  if (left <= 3) return 12 - (left - 1) * 2; // 12, 10, 8
  if (left <= 8) return 4;
  return 0;
}

function skillScore(c: RankCandidate, signals: RankSignals): number {
  const want = norm(signals.skillLevel);
  if (!want) return 0;
  const min = norm(c.min_skill);
  if (!min) return 2; // open to everyone
  return min === want ? 10 : 0;
}

export function scoreCandidate(c: RankCandidate, signals: RankSignals = {}): number {
  return (
    sportScore(c.sport, signals) +
    timeBandScore(c.time_band, signals) +
    distanceScore(c) +
    friendsScore(c) +
    urgencyScore(c) +
    skillScore(c, signals)
  );
}

function toFacts(c: RankCandidate): SessionFacts {
  const band = norm(c.time_band);
  const bucket = norm(c.distance_bucket);
  return {
    weekday: c.weekday ?? "",
    timeBand: (band || "evening") as TimeBand,
    isToday: Boolean(c.is_today),
    isTomorrow: Boolean(c.is_tomorrow),
    distanceKm: typeof c.distance_km === "number" ? c.distance_km : null,
    distanceBucket: (bucket || "far") as DistanceBucket,
    spotsLeft: typeof c.spots_left === "number" ? c.spots_left : null,
    sport: c.sport ?? null,
    venue: c.venue ?? null,
    friendsJoined: typeof c.friends_joined === "number" ? c.friends_joined : 0,
  };
}

/**
 * Top picks in the same `{ sessionId, reason }` shape the AI path returns, so
 * the client does not need to know which one produced them.
 *
 * A full session is never recommended (nobody can join it), and ties break by
 * the sooner start time, then by id, so the order is stable between renders.
 */
export function rankRecommendations(
  candidates: RankCandidate[],
  signals: RankSignals = {},
  limit = 5,
): { sessionId: string; reason: string }[] {
  return candidates
    .filter((c) => !(typeof c.spots_left === "number" && c.spots_left <= 0))
    .map((c) => ({ c, score: scoreCandidate(c, signals) }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const at = Date.parse(a.c.start_at);
      const bt = Date.parse(b.c.start_at);
      if (Number.isFinite(at) && Number.isFinite(bt) && at !== bt) return at - bt;
      return a.c.id < b.c.id ? -1 : a.c.id > b.c.id ? 1 : 0;
    })
    .slice(0, Math.max(1, limit))
    .map(({ c }) => ({ sessionId: c.id, reason: deterministicReason(toFacts(c)) }));
}
