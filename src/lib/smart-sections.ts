/**
 * Pure grouping engine for the Home discovery feed.
 *
 * Takes a single array of upcoming sessions + the viewer's location/preferences
 * and emits a list of dynamic sections (Sessions Tonight, Starting Soon,
 * Almost Full, Nearby Under 5KM, etc.). All math is deterministic and side
 * effect free so it's trivial to unit test.
 *
 * No DB hits. No fetches. Empty sections are dropped — never padded with junk.
 */
import { haversine } from "./geo";

export type SmartSession = {
  id: string;
  title?: string | null;
  start_at: string;
  end_at?: string | null;
  capacity?: number | null;
  joined_count?: number | null;
  lat?: number | null;
  lng?: number | null;
  min_skill?: "beginner" | "intermediate" | "advanced" | "pro" | null;
  status?: string | null;
  sport_id?: string | null;
  sports?: { name?: string | null; slug?: string | null } | null;
  // Pass-through, used by PremiumSessionCard
  [key: string]: any;
};

export type UserPrefs = {
  favoriteSportIds: string[];
  favoriteSportSlugs: string[];
};

export type SmartSection = {
  key: string;
  title: string;
  subtitle: string;
  urgency: "live" | "hot" | "soon" | "calm";
  sessions: SmartSession[];
};

const MIN = 60_000;
const HR = 60 * MIN;

function startMs(s: SmartSession) {
  return new Date(s.start_at).getTime();
}

function distanceKm(s: SmartSession, lat: number, lng: number): number | null {
  if (typeof s.lat !== "number" || typeof s.lng !== "number") return null;
  return haversine(lat, lng, s.lat, s.lng);
}

function fillPct(s: SmartSession): number {
  const cap = typeof s.capacity === "number" && s.capacity > 0 ? s.capacity : 0;
  const joined = typeof s.joined_count === "number" && s.joined_count > 0 ? s.joined_count : 0;
  if (!cap) return 0;
  return Math.min(100, (joined / cap) * 100);
}

function spotsLeft(s: SmartSession): number | null {
  const cap = typeof s.capacity === "number" && s.capacity > 0 ? s.capacity : null;
  if (cap == null) return null;
  const joined = typeof s.joined_count === "number" && s.joined_count > 0 ? s.joined_count : 0;
  return Math.max(0, cap - joined);
}

function localHour(ms: number, tz: string): number {
  // Intl gives the wall-clock hour in the user's timezone without needing
  // tz-math libraries.
  const fmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: tz });
  return Number(fmt.format(new Date(ms)));
}
function localDow(ms: number, tz: string): number {
  // 0 = Sun ... 6 = Sat
  const fmt = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: tz });
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return map[fmt.format(new Date(ms))] ?? 0;
}
function sameLocalDay(aMs: number, bMs: number, tz: string): boolean {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz });
  return fmt.format(new Date(aMs)) === fmt.format(new Date(bMs));
}

function sortByStart(a: SmartSession, b: SmartSession) {
  return startMs(a) - startMs(b);
}

function take<T>(arr: T[], n: number): T[] {
  return arr.slice(0, n);
}

function unique(sessions: SmartSession[]): SmartSession[] {
  const seen = new Set<string>();
  const out: SmartSession[] = [];
  for (const s of sessions) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    out.push(s);
  }
  return out;
}

export type BuildOpts = {
  nowMs: number;
  lat: number;
  lng: number;
  tz: string;
  prefs: UserPrefs;
};

export function buildSmartSections(
  rawSessions: SmartSession[],
  { nowMs, lat, lng, tz, prefs }: BuildOpts,
): SmartSection[] {
  // Always work with future, non-cancelled sessions.
  const sessions = rawSessions
    .filter((s) => s && s.id && s.start_at)
    .filter((s) => startMs(s) >= nowMs - 5 * MIN)
    .filter((s) => (s.status ?? "") !== "cancelled");

  const withDist = sessions.map((s) => ({ s, dKm: distanceKm(s, lat, lng) }));

  // ---- Starting Soon: ≤ 90 min ahead -------------------------------------
  const startingSoon = sessions
    .filter((s) => startMs(s) - nowMs <= 90 * MIN && startMs(s) >= nowMs)
    .sort(sortByStart);

  // ---- Sessions Tonight: today after 17:00 local -------------------------
  const tonight = sessions
    .filter(
      (s) =>
        sameLocalDay(startMs(s), nowMs, tz) &&
        localHour(startMs(s), tz) >= 17,
    )
    .sort(sortByStart);

  // ---- Almost Full: 70%+ filled, not full --------------------------------
  const almostFull = sessions
    .filter((s) => {
      const left = spotsLeft(s);
      return left != null && left > 0 && fillPct(s) >= 70;
    })
    .sort((a, b) => fillPct(b) - fillPct(a));

  // ---- Last Spots Left: 1–3 spots remaining ------------------------------
  const lastSpots = sessions
    .filter((s) => {
      const left = spotsLeft(s);
      return left != null && left >= 1 && left <= 3;
    })
    .sort(sortByStart);

  // ---- Nearby Under 5 KM / 10 KM -----------------------------------------
  const within = (km: number) =>
    withDist
      .filter(({ dKm }) => dKm != null && dKm <= km)
      .sort((a, b) => (a.dKm! - b.dKm!))
      .map(({ s }) => s);

  const near5 = within(5);
  const near10Excl5 = within(10).filter((s) => !near5.find((x) => x.id === s.id));

  // ---- Weekend Sessions: Sat or Sun in user's tz -------------------------
  const weekend = sessions
    .filter((s) => {
      const d = localDow(startMs(s), tz);
      return d === 0 || d === 6;
    })
    .sort(sortByStart);

  // ---- After Work Sessions: weekday 18:00–22:00 --------------------------
  const afterWork = sessions
    .filter((s) => {
      const d = localDow(startMs(s), tz);
      const h = localHour(startMs(s), tz);
      return d >= 1 && d <= 5 && h >= 18 && h < 22;
    })
    .sort(sortByStart);

  // ---- Late Night Football: ≥ 22:00 + football/futsal --------------------
  const lateNightFootball = sessions
    .filter((s) => {
      const slug = (s.sports?.slug ?? "").toLowerCase();
      const name = (s.sports?.name ?? "").toLowerCase();
      const isFootball =
        slug.includes("football") ||
        slug.includes("futsal") ||
        name.includes("football") ||
        name.includes("futsal");
      return isFootball && localHour(startMs(s), tz) >= 22;
    })
    .sort(sortByStart);

  // ---- Your Sports: matches favorite sport ids/slugs ---------------------
  const yourSports = sessions
    .filter((s) => {
      if (!prefs.favoriteSportIds.length && !prefs.favoriteSportSlugs.length) return false;
      if (s.sport_id && prefs.favoriteSportIds.includes(s.sport_id)) return true;
      const slug = (s.sports?.slug ?? "").toLowerCase();
      return slug && prefs.favoriteSportSlugs.includes(slug);
    })
    .sort(sortByStart);

  // ---- Beginner Friendly Tonight ----------------------------------------
  const beginnerTonight = sessions
    .filter(
      (s) =>
        s.min_skill === "beginner" &&
        sameLocalDay(startMs(s), nowMs, tz) &&
        localHour(startMs(s), tz) >= 17,
    )
    .sort(sortByStart);

  // ---- Happening This Week (next 7 days, fallback wide net) -------------
  const thisWeek = sessions
    .filter((s) => startMs(s) - nowMs <= 7 * 24 * HR)
    .sort(sortByStart);

  const sections: SmartSection[] = [
    {
      key: "starting-soon",
      title: "Starting soon",
      subtitle: subtitleStartingSoon(startingSoon, lat, lng),
      urgency: "live",
      sessions: take(startingSoon, 12),
    },
    {
      key: "tonight",
      title: "Sessions tonight",
      subtitle: subtitleCount(tonight.length, "tonight in your area"),
      urgency: "soon",
      sessions: take(tonight, 12),
    },
    {
      key: "last-spots",
      title: "Last spots left",
      subtitle: subtitleLastSpots(lastSpots),
      urgency: "hot",
      sessions: take(unique(lastSpots), 12),
    },
    {
      key: "almost-full",
      title: "Almost full",
      subtitle: subtitleCount(almostFull.length, "filling up fast"),
      urgency: "hot",
      sessions: take(almostFull, 12),
    },
    {
      key: "near-5",
      title: "Nearby — under 5 km",
      subtitle: subtitleCount(near5.length, "within a short drive"),
      urgency: "soon",
      sessions: take(near5, 12),
    },
    {
      key: "your-sports",
      title: "Your sports",
      subtitle: subtitleYourSports(yourSports, prefs),
      urgency: "calm",
      sessions: take(yourSports, 12),
    },
    {
      key: "after-work",
      title: "After-work sessions",
      subtitle: subtitleCount(afterWork.length, "weeknights, 6–10pm"),
      urgency: "calm",
      sessions: take(afterWork, 12),
    },
    {
      key: "weekend",
      title: "Weekend sessions",
      subtitle: subtitleCount(weekend.length, "this Saturday & Sunday"),
      urgency: "calm",
      sessions: take(weekend, 12),
    },
    {
      key: "near-10",
      title: "Nearby — under 10 km",
      subtitle: subtitleCount(near10Excl5.length, "a little further out"),
      urgency: "calm",
      sessions: take(near10Excl5, 12),
    },
    {
      key: "beginner-tonight",
      title: "Beginner-friendly tonight",
      subtitle: subtitleCount(beginnerTonight.length, "all levels welcome"),
      urgency: "calm",
      sessions: take(beginnerTonight, 12),
    },
    {
      key: "late-night-football",
      title: "Late-night football",
      subtitle: subtitleCount(lateNightFootball.length, "10pm and later"),
      urgency: "calm",
      sessions: take(lateNightFootball, 8),
    },
    {
      key: "this-week",
      title: "Happening this week",
      subtitle: subtitleCount(thisWeek.length, "in the next 7 days"),
      urgency: "calm",
      sessions: take(thisWeek, 16),
    },
  ];

  return sections.filter((sec) => sec.sessions.length > 0);
}

// ---- Subtitle helpers (kept pure / tested) -------------------------------

function subtitleCount(count: number, suffix: string): string {
  if (count <= 0) return suffix;
  return `${count} ${count === 1 ? "session" : "sessions"} ${suffix}`;
}

function subtitleStartingSoon(list: SmartSession[], lat: number, lng: number): string {
  if (!list.length) return "Nothing in the next 90 minutes";
  const next = list[0];
  const minsTo = Math.max(1, Math.round((startMs(next) - Date.now()) / MIN));
  const sport = next.sports?.name ?? "Session";
  const dKm = distanceKm(next, lat, lng);
  if (dKm != null && dKm <= 25) {
    return `${sport} in ${minsTo} min · ${dKm.toFixed(1)} km away`;
  }
  return `${sport} in ${minsTo} min`;
}

function subtitleLastSpots(list: SmartSession[]): string {
  if (!list.length) return "All spots open right now";
  const min = Math.min(...list.map((s) => spotsLeft(s) ?? Infinity));
  if (min === 1) return `Only 1 spot left in ${list.length} ${list.length === 1 ? "session" : "sessions"}`;
  return `${list.length} ${list.length === 1 ? "session" : "sessions"} with ${min} or fewer spots left`;
}

function subtitleYourSports(list: SmartSession[], prefs: UserPrefs): string {
  if (!list.length) return "Pick favorites to see them here";
  const top = list[0]?.sports?.name ?? "your sports";
  return `${list.length} upcoming · ${top}`;
}
