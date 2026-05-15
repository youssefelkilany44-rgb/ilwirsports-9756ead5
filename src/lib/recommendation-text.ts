/**
 * Deterministic recommendation text + AI reason validation.
 *
 * Source of truth = backend session metadata. AI reasons are only kept when
 * they don't contradict the real weekday, time band, "today" claim, or
 * "nearby" claim. Invalid AI reasons are replaced with a deterministic
 * caption built from the actual session data.
 */
import type { DiscoverySession } from "@/lib/discovery";
import { haversine } from "@/lib/geo";

export type TimeBand = "morning" | "afternoon" | "evening" | "late_night";

export function getTimeBand(d: Date): TimeBand {
  const h = d.getHours();
  if (h >= 5 && h < 12) return "morning";
  if (h >= 12 && h < 17) return "afternoon";
  if (h >= 17 && h < 22) return "evening";
  return "late_night";
}

export function timeBandLabel(b: TimeBand): string {
  return b === "late_night" ? "Late night" : b.charAt(0).toUpperCase() + b.slice(1);
}

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export function getWeekdayName(d: Date): string {
  return WEEKDAYS[d.getDay()];
}

export function isToday(d: Date, now = new Date()): boolean {
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export function isTomorrow(d: Date, now = new Date()): boolean {
  const t = new Date(now);
  t.setDate(t.getDate() + 1);
  return (
    d.getFullYear() === t.getFullYear() &&
    d.getMonth() === t.getMonth() &&
    d.getDate() === t.getDate()
  );
}

export type DistanceBucket = "close" | "nearby" | "far";

export function distanceBucket(distanceKm: number | null, radiusKm: number): DistanceBucket {
  if (distanceKm == null) return "far";
  if (distanceKm <= radiusKm * 0.5) return "close";
  if (distanceKm <= radiusKm) return "nearby";
  return "far";
}

export type SessionFacts = {
  weekday: string;
  timeBand: TimeBand;
  isToday: boolean;
  isTomorrow: boolean;
  distanceKm: number | null;
  distanceBucket: DistanceBucket;
  spotsLeft: number | null;
  sport: string | null;
  venue: string | null;
  friendsJoined: number;
};

export function getSessionFacts(
  s: DiscoverySession,
  opts: {
    now?: Date;
    geo?: { lat: number; lng: number } | null;
    radiusKm: number;
    joined?: number;
    friendsJoined?: number;
  },
): SessionFacts {
  const now = opts.now ?? new Date();
  const start = new Date(s.start_at);
  const distanceKm =
    opts.geo && s.lat != null && s.lng != null
      ? Number(haversine(opts.geo.lat, opts.geo.lng, s.lat, s.lng).toFixed(1))
      : null;
  const joined = opts.joined ?? 0;
  const spotsLeft = s.capacity ? Math.max(0, s.capacity - joined) : null;
  return {
    weekday: getWeekdayName(start),
    timeBand: getTimeBand(start),
    isToday: isToday(start, now),
    isTomorrow: isTomorrow(start, now),
    distanceKm,
    distanceBucket: distanceBucket(distanceKm, opts.radiusKm),
    spotsLeft,
    sport: s.sports?.name ?? null,
    venue: s.venue_name ?? null,
    friendsJoined: opts.friendsJoined ?? 0,
  };
}

/**
 * Validate an AI-written one-liner against the real session facts.
 * Returns true only if the text doesn't contradict any concrete claim.
 */
export function isReasonConsistent(reason: string, f: SessionFacts): boolean {
  if (!reason) return false;
  const lower = reason.toLowerCase();

  // Weekday claims must match the actual weekday.
  for (const wd of WEEKDAYS) {
    if (lower.includes(wd.toLowerCase()) && wd !== f.weekday) return false;
  }

  // Time-band claims must match the real band.
  const bandWords: Record<TimeBand, string[]> = {
    morning: ["morning"],
    afternoon: ["afternoon"],
    evening: ["evening"],
    late_night: ["late night", "midnight"],
  };
  for (const band of Object.keys(bandWords) as TimeBand[]) {
    for (const w of bandWords[band]) {
      if (lower.includes(w) && band !== f.timeBand) return false;
    }
  }

  // "Tonight" only valid if today AND evening/late_night.
  if (lower.includes("tonight")) {
    if (!f.isToday) return false;
    if (f.timeBand !== "evening" && f.timeBand !== "late_night") return false;
  }

  // "Today" only valid if today.
  if (/\btoday\b/.test(lower) && !f.isToday) return false;
  // "Tomorrow" only valid if tomorrow.
  if (/\btomorrow\b/.test(lower) && !f.isTomorrow) return false;

  // "Nearby" / "near you" only valid inside the radius.
  if ((lower.includes("nearby") || lower.includes("near you")) && f.distanceBucket === "far") {
    return false;
  }

  // Friend-count claims must not exceed reality.
  const friendMatch = lower.match(/(\d+)\s+(?:friend|teammate|regular)/);
  if (friendMatch) {
    const n = parseInt(friendMatch[1], 10);
    if (n > f.friendsJoined) return false;
  }

  return true;
}

/**
 * Build a deterministic caption from real session facts. Used as the
 * fallback whenever AI text fails validation or the model is unavailable.
 */
export function deterministicReason(f: SessionFacts): string {
  const parts: string[] = [];
  if (f.isToday) parts.push("Today");
  else if (f.isTomorrow) parts.push("Tomorrow");
  else parts.push(f.weekday);
  parts.push(timeBandLabel(f.timeBand).toLowerCase());

  let lead = parts.join(" · ");
  if (f.sport) lead = `${f.sport} · ${lead}`;

  const tail: string[] = [];
  if (f.distanceKm != null && f.distanceBucket !== "far") {
    tail.push(`${f.distanceKm} km away`);
  }
  if (f.spotsLeft != null && f.spotsLeft > 0 && f.spotsLeft <= 3) {
    tail.push(`${f.spotsLeft} spot${f.spotsLeft === 1 ? "" : "s"} left`);
  }
  if (f.friendsJoined > 0) {
    tail.push(`${f.friendsJoined} friend${f.friendsJoined === 1 ? "" : "s"} joined`);
  }
  return tail.length ? `${lead} — ${tail.join(", ")}` : lead;
}

/**
 * Hard filter to enforce user preferences before rails / AI run.
 * Distance, sport, skill, time band, status, capacity — backend truth wins.
 */
export function filterSessionsByPrefs(
  sessions: DiscoverySession[],
  opts: {
    prefs: {
      favorite_sport_ids?: string[] | null;
      skill_level?: string | null;
      preferred_distance_km?: number | null;
      preferred_time_bands?: string[] | null;
    } | null;
    geo: { lat: number; lng: number } | null;
    joinedCounts: Record<string, number>;
  },
): DiscoverySession[] {
  const prefs = opts.prefs ?? {};
  const radius = Number(prefs.preferred_distance_km ?? 0) || 0;
  const favs = (prefs.favorite_sport_ids ?? []).filter(Boolean);
  const skill = (prefs.skill_level ?? "any").toLowerCase();
  const bands = (prefs.preferred_time_bands ?? []) as TimeBand[];

  return sessions.filter((s) => {
    if (s.status === "cancelled") return false;

    // Distance: only enforce when we have geo AND a radius preference.
    if (radius > 0 && opts.geo && s.lat != null && s.lng != null) {
      const d = haversine(opts.geo.lat, opts.geo.lng, s.lat, s.lng);
      if (d > radius) return false;
    }

    // Favorite sports — only enforce if user picked some.
    if (favs.length && s.sport_id && !favs.includes(s.sport_id)) return false;

    // Skill — "any" disables the gate. Beginner-tagged sessions are open.
    if (skill !== "any") {
      const ms = (s.min_skill ?? "").toLowerCase();
      if (ms && ms !== "any" && ms !== "all") {
        const order = ["beginner", "intermediate", "advanced"];
        const userIdx = order.indexOf(skill);
        const sessIdx = order.indexOf(ms);
        if (userIdx !== -1 && sessIdx !== -1 && sessIdx > userIdx) return false;
      }
    }

    // Time band — only enforce if user picked some.
    if (bands.length) {
      const sb = getTimeBand(new Date(s.start_at));
      if (!bands.includes(sb)) return false;
    }

    // Capacity — drop full sessions from recommendations.
    if (s.capacity && opts.joinedCounts[s.id] != null) {
      const remaining = s.capacity - (opts.joinedCounts[s.id] ?? 0);
      if (remaining <= 0) return false;
    }

    return true;
  });
}
