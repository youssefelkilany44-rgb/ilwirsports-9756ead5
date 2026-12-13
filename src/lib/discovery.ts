/**
 * Smart discovery engine — pure rail builder.
 *
 * Given a flat list of upcoming sessions plus contextual signals (now, geo,
 * user preferences, friend joins, view velocity), return an ordered list of
 * non-empty rails for the Home feed. No React, no Supabase — fully unit
 * testable.
 */
import { haversine } from "@/lib/geo";

export type DiscoverySession = {
  id: string;
  title?: string | null;
  venue_name?: string | null;
  venue_address?: string | null;
  city?: string | null;
  start_at: string;
  capacity?: number | null;
  fee_cents?: number | null;
  currency?: string | null;
  status?: string | null;
  sport_id?: string | null;
  host_id?: string | null;
  lat?: number | null;
  lng?: number | null;
  min_skill?: string | null;
  play_format?: string | null;
  sports?: { name?: string | null; slug?: string | null } | null;
  // Presentation-only enrichments attached by the discovery/home server fns
  // and (client-side) haversine. Optional so pure builders don't require them.
  host_name?: string | null;
  host_avatar_url?: string | null;
  host_tier?: string | null;
  host_is_verified?: boolean | null;
  host_verified_trigger?: string | null;
  distance_km?: number | null;
};

export type UserSportPrefs = {
  favorite_sport_ids: string[];
  skill_level: "beginner" | "intermediate" | "advanced" | "any";
  preferred_distance_km: number;
  preferred_time_bands: string[];
  barakah_mode: boolean;
};

export type RailCtx = {
  now: Date;
  geo?: { lat: number; lng: number } | null;
  area?: string | null;
  prefs?: UserSportPrefs | null;
  joinedCounts: Map<string, number>;
  friendsJoined: Map<string, number>;
  viewVelocity: Map<string, number>; // views in last 6h
  prayerStreak?: number; // unique days logged in last 7
};

export type RailTone = "urgent" | "live" | "warm" | "calm";

export type Rail = {
  id: string;
  title: string;
  subtitle?: string;
  tone: RailTone;
  sessions: DiscoverySession[];
};

const HOUR = 3600 * 1000;

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function distanceKm(s: DiscoverySession, geo?: RailCtx["geo"]): number | null {
  if (!geo || s.lat == null || s.lng == null) return null;
  return haversine(geo.lat, geo.lng, s.lat, s.lng);
}

export function remainingSpots(s: DiscoverySession, joined: number): number | null {
  if (!s.capacity || s.capacity <= 0) return null;
  return Math.max(0, s.capacity - joined);
}

export function fillPct(s: DiscoverySession, joined: number): number {
  if (!s.capacity || s.capacity <= 0) return 0;
  return Math.min(100, (joined / s.capacity) * 100);
}

export type Bucket =
  | "starting_soon"
  | "tonight"
  | "tomorrow"
  | "this_week"
  | "weekend"
  | "morning"
  | "afternoon"
  | "evening"
  | "late_night"
  | "almost_full"
  | "last_spots"
  | "after_work"
  | "trending"
  | "your_sport"
  | "beginner"
  | "competitive"
  | "barakah"
  | "fajr_club"
  | "friends_playing";

export function classifySession(s: DiscoverySession, ctx: RailCtx): Set<Bucket> {
  const tags = new Set<Bucket>();
  const start = new Date(s.start_at).getTime();
  const now = ctx.now.getTime();
  const diff = start - now;
  if (diff < 0) return tags;

  // Hour and same-day are wall-clock concepts — they must use the user's
  // local timezone. Tests pin TZ=Asia/Kuala_Lumpur via vitest.config so
  // CI matches production browser behavior.
  const hour = new Date(s.start_at).getHours();
  const sameDay = startOfDay(new Date(start)).getTime() === startOfDay(ctx.now).getTime();
  const tomorrowStart = startOfDay(new Date(now + 24 * HOUR)).getTime();
  const isTomorrow = startOfDay(new Date(start)).getTime() === tomorrowStart;
  const dow = new Date(start).getDay();

  if (diff <= 90 * 60 * 1000) tags.add("starting_soon");
  if (sameDay && hour >= 17) tags.add("tonight");
  if (isTomorrow) tags.add("tomorrow");
  if (diff <= 7 * 24 * HOUR) tags.add("this_week");
  if ((dow === 0 || dow === 6 || dow === 5) && diff <= 7 * 24 * HOUR) tags.add("weekend");

  if (hour >= 5 && hour < 12) tags.add("morning");
  else if (hour >= 12 && hour < 17) tags.add("afternoon");
  else if (hour >= 17 && hour < 22) tags.add("evening");
  else tags.add("late_night");

  if (hour >= 18 && hour <= 22 && diff <= 36 * HOUR) tags.add("after_work");

  const joined = ctx.joinedCounts.get(s.id) ?? 0;
  const remaining = remainingSpots(s, joined);
  const pct = fillPct(s, joined);
  if (remaining !== null && remaining > 0 && remaining <= 2) tags.add("last_spots");
  if (remaining !== null && remaining > 0 && pct >= 70) tags.add("almost_full");

  const v = ctx.viewVelocity.get(s.id) ?? 0;
  if (v >= 5) tags.add("trending");

  if (
    ctx.prefs?.favorite_sport_ids?.length &&
    s.sport_id &&
    ctx.prefs.favorite_sport_ids.includes(s.sport_id)
  ) {
    tags.add("your_sport");
  }
  const skill = (s.min_skill ?? "").toLowerCase();
  if (!skill || skill === "beginner" || skill === "all" || skill === "any") tags.add("beginner");
  if (skill === "advanced" || skill === "competitive" || skill === "expert")
    tags.add("competitive");

  // Barakah: dawn/Fajr-window sessions (4–7am).
  if (hour >= 4 && hour < 7) tags.add("barakah");
  // Fajr Club: Barakah + (barakah_mode on or strong prayer streak).
  if (hour >= 4 && hour < 7 && (ctx.prefs?.barakah_mode || (ctx.prayerStreak ?? 0) >= 3)) {
    tags.add("fajr_club");
  }

  // Friends playing
  if ((ctx.friendsJoined.get(s.id) ?? 0) > 0) tags.add("friends_playing");

  return tags;
}

function nearby(sessions: DiscoverySession[], geo: RailCtx["geo"], maxKm: number) {
  if (!geo) return [];
  return sessions
    .map((s) => ({ s, d: distanceKm(s, geo) }))
    .filter((x) => x.d != null && x.d <= maxKm)
    .sort((a, b) => a.d! - b.d!)
    .map((x) => x.s);
}

export function buildRails(allSessions: DiscoverySession[], ctx: RailCtx): Rail[] {
  // pre-classify once
  const tagged = allSessions.map((s) => ({ s, tags: classifySession(s, ctx) }));
  const has = (b: Bucket) => tagged.filter((t) => t.tags.has(b)).map((t) => t.s);

  const rails: Rail[] = [];

  const push = (rail: Rail, max = 12) => {
    if (rail.sessions.length === 0) return;
    rails.push({ ...rail, sessions: rail.sessions.slice(0, max) });
  };

  push({
    id: "starting_soon",
    title: "Starting soon",
    subtitle: "Within the next 90 minutes",
    tone: "urgent",
    sessions: has("starting_soon").sort((a, b) => +new Date(a.start_at) - +new Date(b.start_at)),
  });

  push({
    id: "last_spots",
    title: "Last spots left",
    subtitle: "Grab them before they go",
    tone: "urgent",
    sessions: has("last_spots"),
  });

  push({
    id: "friends_playing",
    title: "Friends playing",
    subtitle: "Players you follow are in",
    tone: "live",
    sessions: has("friends_playing").sort(
      (a, b) => (ctx.friendsJoined.get(b.id) ?? 0) - (ctx.friendsJoined.get(a.id) ?? 0),
    ),
  });

  push({
    id: "fajr_club",
    title: "Fajr Sports Club",
    subtitle: "Dawn sessions for the disciplined",
    tone: "warm",
    sessions: has("fajr_club").sort((a, b) => +new Date(a.start_at) - +new Date(b.start_at)),
  });

  push({
    id: "barakah",
    title: "Barakah sessions",
    subtitle: "Dawn-window pickup, before the day starts",
    tone: "calm",
    sessions: has("barakah"),
  });

  push({
    id: "almost_full",
    title: "Almost full",
    subtitle: "70%+ taken — join before it locks",
    tone: "urgent",
    sessions: has("almost_full"),
  });

  push({
    id: "tonight",
    title: "Sessions tonight",
    subtitle: ctx.area ? `Around ${ctx.area}` : "Lock in your evening",
    tone: "live",
    sessions: has("tonight"),
  });

  if (ctx.geo) {
    const near5 = nearby(allSessions, ctx.geo, 5);
    push({
      id: "nearby_5",
      title: "Within 5 km",
      subtitle: `${near5.length} ${near5.length === 1 ? "session" : "sessions"} close to you`,
      tone: "live",
      sessions: near5,
    });
    const near10 = nearby(allSessions, ctx.geo, 10).filter(
      (s) => !near5.find((n) => n.id === s.id),
    );
    push({
      id: "nearby_10",
      title: "Within 10 km",
      tone: "live",
      sessions: near10,
    });
  }

  if (ctx.prefs?.favorite_sport_ids?.length) {
    push({
      id: "your_sport",
      title: "Your sports",
      subtitle: "Picked from your favorites",
      tone: "warm",
      sessions: has("your_sport"),
    });
  }

  push({
    id: "trending",
    title: "Trending near you",
    subtitle: "Players are checking these out",
    tone: "warm",
    sessions: has("trending"),
  });

  push({
    id: "after_work",
    title: "After-work sessions",
    subtitle: "6pm – 10pm",
    tone: "warm",
    sessions: has("after_work").sort((a, b) => +new Date(a.start_at) - +new Date(b.start_at)),
  });

  push({
    id: "beginner",
    title: "Beginner friendly",
    subtitle: "Open skill level",
    tone: "calm",
    sessions: has("beginner"),
  });

  push({
    id: "competitive",
    title: "Competitive sessions",
    subtitle: "Bring your A-game",
    tone: "warm",
    sessions: has("competitive"),
  });

  push({
    id: "weekend",
    title: "Weekend sessions",
    tone: "calm",
    sessions: has("weekend"),
  });

  push({
    id: "this_week",
    title: "Happening this week",
    tone: "calm",
    sessions: has("this_week"),
  });

  if (ctx.area) {
    push({
      id: "popular_area",
      title: `Popular around ${ctx.area}`,
      tone: "warm",
      sessions: nearby(allSessions, ctx.geo, 25),
    });
  }

  // De-duplicate trailing rails. Only drop a rail when an EARLIER rail has
  // the exact same roster (same set of session ids). Subset-based dedup
  // hides legitimately distinct framings (e.g. "weekend" being a subset of
  // "this_week"). Geo and social rails carry a distinct perspective
  // (distance, friends) and are always preserved even on exact overlap.
  const dedupExempt = new Set([
    "nearby_5",
    "nearby_10",
    "popular_area",
    "friends_playing",
    "your_sport",
  ]);
  const seenSets: Set<string>[] = [];
  const filtered: Rail[] = [];
  const sig = (ids: Set<string>) => [...ids].sort().join("|");
  for (const r of rails) {
    const ids = new Set(r.sessions.map((s) => s.id));
    if (!dedupExempt.has(r.id)) {
      const key = sig(ids);
      if (seenSets.some((prev) => sig(prev) === key)) continue;
    }
    filtered.push(r);
    seenSets.push(ids);
  }

  return filtered;
}
