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
    joined?: number | null;
    friendsJoined?: number;
  },
): SessionFacts {
  const now = opts.now ?? new Date();
  const start = new Date(s.start_at);
  const distanceKm =
    opts.geo && s.lat != null && s.lng != null
      ? Number(haversine(opts.geo.lat, opts.geo.lng, s.lat, s.lng).toFixed(1))
      : null;
  const joined = opts.joined;
  const spotsLeft = s.capacity && joined != null ? Math.max(0, s.capacity - joined) : null;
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

export type ReasonRejectRule =
  | "empty"
  | "weekday_mismatch"
  | "time_band_mismatch"
  | "tonight_not_today"
  | "tonight_not_evening"
  | "today_mismatch"
  | "tomorrow_mismatch"
  | "nearby_out_of_radius"
  | "friend_count_inflated";

export type ReasonValidation =
  | { ok: true }
  | { ok: false; rule: ReasonRejectRule; detail?: string };

/**
 * Validate an AI-written one-liner against real session facts. Returns
 * { ok: true } when the text is safe to display, otherwise the specific
 * rule that failed (used for telemetry on rejected captions).
 */
export function validateReason(reason: string, f: SessionFacts): ReasonValidation {
  if (!reason) return { ok: false, rule: "empty" };
  const lower = reason.toLowerCase();

  for (const wd of WEEKDAYS) {
    if (lower.includes(wd.toLowerCase()) && wd !== f.weekday) {
      return { ok: false, rule: "weekday_mismatch", detail: `${wd} vs ${f.weekday}` };
    }
  }

  const bandWords: Record<TimeBand, string[]> = {
    morning: ["morning"],
    afternoon: ["afternoon"],
    evening: ["evening"],
    late_night: ["late night", "midnight"],
  };
  for (const band of Object.keys(bandWords) as TimeBand[]) {
    for (const w of bandWords[band]) {
      if (lower.includes(w) && band !== f.timeBand) {
        return { ok: false, rule: "time_band_mismatch", detail: `${band} vs ${f.timeBand}` };
      }
    }
  }

  if (lower.includes("tonight")) {
    if (!f.isToday) return { ok: false, rule: "tonight_not_today" };
    if (f.timeBand !== "evening" && f.timeBand !== "late_night") {
      return { ok: false, rule: "tonight_not_evening", detail: f.timeBand };
    }
  }

  if (/\btoday\b/.test(lower) && !f.isToday) return { ok: false, rule: "today_mismatch" };
  if (/\btomorrow\b/.test(lower) && !f.isTomorrow) return { ok: false, rule: "tomorrow_mismatch" };

  if ((lower.includes("nearby") || lower.includes("near you")) && f.distanceBucket === "far") {
    return { ok: false, rule: "nearby_out_of_radius" };
  }

  const friendMatch = lower.match(/(\d+)\s+(?:friend|teammate|regular)/);
  if (friendMatch) {
    const n = parseInt(friendMatch[1], 10);
    if (n > f.friendsJoined) {
      return { ok: false, rule: "friend_count_inflated", detail: `${n}>${f.friendsJoined}` };
    }
  }

  return { ok: true };
}

/** Boolean wrapper kept for existing call sites. */
export function isReasonConsistent(reason: string, f: SessionFacts): boolean {
  return validateReason(reason, f).ok;
}

/**
 * Deterministic chip labels derived from the same SessionFacts that drive
 * filtering and validation. UI must render these (not its own derived
 * labels) on AI-recommended cards so badges can never drift from the
 * filtered dataset.
 */
export function factBadges(f: SessionFacts): {
  day: string;
  timeBand: string;
  distance: string | null;
} {
  const day = f.isToday ? "Today" : f.isTomorrow ? "Tomorrow" : f.weekday;
  const distance =
    f.distanceBucket === "close"
      ? "Close"
      : f.distanceBucket === "nearby"
        ? "Nearby"
        : f.distanceKm != null
          ? "Far"
          : null;
  return { day, timeBand: timeBandLabel(f.timeBand), distance };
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
