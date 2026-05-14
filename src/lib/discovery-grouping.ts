/**
 * Pure helpers that turn a raw list of upcoming sessions into the smart
 * "discovery rails" rendered on the Home tab. No I/O — easy to unit test.
 *
 * Inputs are already filtered to upcoming non-cancelled sessions. Output is
 * an ordered list of sections; sections with zero matches are omitted by the
 * caller.
 */
import { haversine } from "@/lib/geo";

export type DiscoverySession = {
  id: string;
  title: string;
  description?: string | null;
  venue_name?: string | null;
  venue_address?: string | null;
  start_at: string;
  end_at?: string | null;
  capacity: number | null;
  fee_cents?: number | null;
  currency?: string | null;
  status?: string | null;
  sport_id?: string | null;
  host_id?: string | null;
  lat?: number | null;
  lng?: number | null;
  min_skill?: "beginner" | "intermediate" | "advanced" | "pro" | null;
  gender?: string | null;
  play_format?: string | null;
  visibility?: string | null;
  recurrence_rule?: string | null;
  sports?: { name?: string | null; slug?: string | null } | null;
  joined_count?: number | null;
  /** Distance from the viewer in km, when geo is known. */
  distance_km?: number | null;
  /** Computed urgency tags: hot, almost_full, starting_soon, last_spots, trending. */
  energy_tags?: string[];
};

export type UserContext = {
  lat?: number | null;
  lng?: number | null;
  /** Sport ids the viewer has joined recently, ordered by frequency. */
  favoriteSportIds: string[];
  /** Venue names the viewer joined recently. */
  favoriteVenues: string[];
  /** Hours of the day the viewer most often plays (0-23). */
  preferredHours: number[];
  /** Has the viewer enabled prayer/barakah tracking? */
  barakahMode: boolean;
};

export type Section = {
  id: string;
  eyebrow: string;
  title: string;
  subtitle?: string;
  accent: "emerald" | "gold" | "rose" | "violet" | "sky";
  /** Show a pulsing live dot in the header. */
  live?: boolean;
  sessions: DiscoverySession[];
};

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/**
 * Decorate raw sessions with distance + energy tags. Pure.
 */
export function enrichSessions(
  sessions: DiscoverySession[],
  ctx: UserContext,
  now: Date = new Date(),
): DiscoverySession[] {
  return sessions.map((s) => {
    const distance_km =
      ctx.lat != null && ctx.lng != null && s.lat != null && s.lng != null
        ? Number(haversine(ctx.lat, ctx.lng, s.lat, s.lng).toFixed(2))
        : s.distance_km ?? null;

    const tags: string[] = [];
    const start = new Date(s.start_at).getTime();
    const minsToStart = (start - now.getTime()) / 60_000;
    if (minsToStart > 0 && minsToStart <= 90) tags.push("starting_soon");

    const cap = s.capacity ?? 0;
    const taken = s.joined_count ?? 0;
    if (cap > 0) {
      const pct = (taken / cap) * 100;
      const left = Math.max(0, cap - taken);
      if (left > 0 && left <= 3) tags.push("last_spots");
      if (pct >= 70 && left > 0) tags.push("almost_full");
      if (pct >= 85 && left > 0) tags.push("hot");
    }
    if (taken >= 4 && distance_km != null && distance_km <= 15) tags.push("trending");

    return { ...s, distance_km, energy_tags: tags };
  });
}

/** Best 8 by start time, used for most rails. */
const cap = (arr: DiscoverySession[], n = 8) => arr.slice(0, n);

const isSameLocalDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/**
 * Build the rails. Sections without sessions are filtered out by `compact`.
 */
export function buildSections(
  enriched: DiscoverySession[],
  ctx: UserContext,
  now: Date = new Date(),
): Section[] {
  const today = now;
  const tomorrow = new Date(now.getTime() + DAY_MS);
  const weekEnd = new Date(now.getTime() + 7 * DAY_MS);

  const within = (s: DiscoverySession, ms: number) =>
    new Date(s.start_at).getTime() - now.getTime() <= ms;
  const after = (s: DiscoverySession, ms: number) =>
    new Date(s.start_at).getTime() - now.getTime() > ms;
  const startHour = (s: DiscoverySession) => new Date(s.start_at).getHours();
  const startDOW = (s: DiscoverySession) => new Date(s.start_at).getDay();
  const isToday = (s: DiscoverySession) => isSameLocalDay(new Date(s.start_at), today);
  const isTomorrow = (s: DiscoverySession) =>
    isSameLocalDay(new Date(s.start_at), tomorrow);
  const isWeekend = (s: DiscoverySession) => {
    const d = startDOW(s);
    return d === 0 || d === 5 || d === 6; // Fri/Sat/Sun
  };
  const sportSlug = (s: DiscoverySession) => (s.sports?.slug ?? "").toLowerCase();
  const sportName = (s: DiscoverySession) => (s.sports?.name ?? "").toLowerCase();
  const text = (s: DiscoverySession) =>
    `${s.title ?? ""} ${s.description ?? ""}`.toLowerCase();
  const venueText = (s: DiscoverySession) =>
    `${s.venue_name ?? ""} ${s.venue_address ?? ""}`.toLowerCase();

  const byStart = (a: DiscoverySession, b: DiscoverySession) =>
    new Date(a.start_at).getTime() - new Date(b.start_at).getTime();
  const byDistance = (a: DiscoverySession, b: DiscoverySession) =>
    (a.distance_km ?? 999) - (b.distance_km ?? 999);
  const byPopularity = (a: DiscoverySession, b: DiscoverySession) =>
    (b.joined_count ?? 0) - (a.joined_count ?? 0);

  const sections: Section[] = [];
  const push = (s: Section) => {
    if (s.sessions.length > 0) sections.push(s);
  };

  // 1. Starting Soon — pulsing live
  push({
    id: "starting_soon",
    eyebrow: "Live now",
    title: "Starting in 90 min",
    subtitle: "Quick join — players warming up",
    accent: "emerald",
    live: true,
    sessions: cap(
      enriched.filter((s) => within(s, 90 * 60_000) && after(s, -15 * 60_000)).sort(byStart),
    ),
  });

  // 2. Sessions Tonight (today, after 16:00)
  push({
    id: "tonight",
    eyebrow: "Tonight",
    title: "Sessions tonight",
    accent: "gold",
    sessions: cap(
      enriched.filter((s) => isToday(s) && startHour(s) >= 16).sort(byStart),
    ),
  });

  // 3. Last Spots Left
  push({
    id: "last_spots",
    eyebrow: "Don't miss out",
    title: "Last spots left",
    subtitle: "1–3 spots remaining",
    accent: "rose",
    sessions: cap(
      enriched.filter((s) => s.energy_tags?.includes("last_spots")).sort(byStart),
    ),
  });

  // 4. Almost Full
  push({
    id: "almost_full",
    eyebrow: "Filling fast",
    title: "Almost full",
    accent: "rose",
    sessions: cap(
      enriched
        .filter(
          (s) =>
            s.energy_tags?.includes("almost_full") &&
            !s.energy_tags?.includes("last_spots"),
        )
        .sort(byPopularity),
    ),
  });

  // 5. Trending Near You
  if (ctx.lat != null && ctx.lng != null) {
    push({
      id: "trending",
      eyebrow: "Hot",
      title: "Trending near you",
      accent: "violet",
      sessions: cap(
        enriched.filter((s) => s.energy_tags?.includes("trending")).sort(byPopularity),
      ),
    });
  }

  // 6. Nearby <5km / <10km
  if (ctx.lat != null && ctx.lng != null) {
    push({
      id: "near_5",
      eyebrow: "On your block",
      title: "Within 5 km",
      accent: "emerald",
      sessions: cap(
        enriched.filter((s) => (s.distance_km ?? 99) <= 5).sort(byDistance),
      ),
    });
    push({
      id: "near_10",
      eyebrow: "Short ride",
      title: "Within 10 km",
      accent: "sky",
      sessions: cap(
        enriched
          .filter((s) => (s.distance_km ?? 99) > 5 && (s.distance_km ?? 99) <= 10)
          .sort(byDistance),
      ),
    });
  }

  // 7. Your Sports — joined sport ids
  if (ctx.favoriteSportIds.length > 0) {
    push({
      id: "your_sports",
      eyebrow: "Your sports",
      title: "Your weekly sports",
      accent: "emerald",
      sessions: cap(
        enriched.filter((s) => s.sport_id && ctx.favoriteSportIds.includes(s.sport_id)).sort(byStart),
      ),
    });
  }

  // 8. Recommended For You — favorite sport + within 15km, ranked by start
  if (ctx.favoriteSportIds.length > 0) {
    push({
      id: "recommended",
      eyebrow: "For you",
      title: "Recommended",
      subtitle: "Based on what you've played",
      accent: "gold",
      sessions: cap(
        enriched
          .filter(
            (s) =>
              s.sport_id &&
              ctx.favoriteSportIds.includes(s.sport_id) &&
              (ctx.lat == null || (s.distance_km ?? 99) <= 15),
          )
          .sort(byStart),
      ),
    });
  }

  // 9. Recently Joined By Players Like You — high-joined sessions matching your sports
  if (ctx.favoriteSportIds.length > 0) {
    push({
      id: "players_like_you",
      eyebrow: "Community",
      title: "Players like you joined",
      accent: "violet",
      sessions: cap(
        enriched
          .filter(
            (s) => s.sport_id && ctx.favoriteSportIds.includes(s.sport_id) && (s.joined_count ?? 0) >= 3,
          )
          .sort(byPopularity),
      ),
    });
  }

  // 10. Beginner Friendly Tonight
  push({
    id: "beginner_tonight",
    eyebrow: "Welcoming",
    title: "Beginner-friendly tonight",
    accent: "sky",
    sessions: cap(
      enriched.filter((s) => isToday(s) && s.min_skill === "beginner").sort(byStart),
    ),
  });

  // 11. Competitive Sessions This Week
  push({
    id: "competitive_week",
    eyebrow: "Bring your best",
    title: "Competitive this week",
    accent: "rose",
    sessions: cap(
      enriched
        .filter((s) => within(s, 7 * DAY_MS) && (s.min_skill === "advanced" || s.min_skill === "pro"))
        .sort(byStart),
    ),
  });

  // 12. Late Night Football — sport football & start ≥ 21
  push({
    id: "late_football",
    eyebrow: "Under the lights",
    title: "Late night football",
    accent: "violet",
    sessions: cap(
      enriched
        .filter((s) => /football|futsal|soccer/.test(sportSlug(s) + sportName(s)) && startHour(s) >= 21)
        .sort(byStart),
    ),
  });

  // 13. Fajr Sports Club — start hour 4-7
  push({
    id: "fajr",
    eyebrow: "Before fajr",
    title: "Fajr Sports Club",
    subtitle: "Dawn sessions",
    accent: "gold",
    sessions: cap(
      enriched.filter((s) => startHour(s) >= 4 && startHour(s) <= 7).sort(byStart),
    ),
  });

  // 14. Barakah Sessions — explicit prayer break / halal / barakah signal
  push({
    id: "barakah",
    eyebrow: "Barakah",
    title: "Barakah sessions",
    accent: "gold",
    sessions: cap(
      enriched
        .filter(
          (s) =>
            /barakah|halal|prayer|maghrib|isha|fajr/.test(text(s) + " " + venueText(s)),
        )
        .sort(byStart),
    ),
  });

  // 15. After Work — weekday 18-22
  push({
    id: "after_work",
    eyebrow: "Wind down",
    title: "After work",
    accent: "emerald",
    sessions: cap(
      enriched
        .filter((s) => {
          const d = startDOW(s);
          const h = startHour(s);
          return d >= 1 && d <= 5 && h >= 18 && h <= 22;
        })
        .sort(byStart),
    ),
  });

  // 16. Weekend Sessions
  push({
    id: "weekend",
    eyebrow: "Weekend",
    title: "Weekend sessions",
    accent: "gold",
    sessions: cap(enriched.filter(isWeekend).sort(byStart)),
  });

  // 17. Tomorrow
  push({
    id: "tomorrow",
    eyebrow: "Tomorrow",
    title: "Tomorrow's lineup",
    accent: "sky",
    sessions: cap(enriched.filter(isTomorrow).sort(byStart)),
  });

  // 18. Popular Around Kuala Lumpur
  push({
    id: "popular_kl",
    eyebrow: "City pulse",
    title: "Popular around Kuala Lumpur",
    accent: "emerald",
    sessions: cap(
      enriched
        .filter(
          (s) =>
            /kuala lumpur|\bkl\b|wangsa|cheras|bangsar|klcc|setapak|ampang|petaling/.test(
              venueText(s),
            ),
        )
        .sort(byPopularity),
    ),
  });

  // 19. Happening This Week
  push({
    id: "this_week",
    eyebrow: "This week",
    title: "Happening this week",
    accent: "emerald",
    sessions: cap(
      enriched
        .filter((s) => within(s, 7 * DAY_MS) && new Date(s.start_at) > weekEnd === false)
        .sort(byStart),
      12,
    ),
  });

  // ============================================================
  // "This Week" dynamic rails — surface the next 7 days with
  // weekday-aware prioritization, distance bands, and habit signals.
  // ============================================================

  const todayDOW = today.getDay(); // 0=Sun .. 6=Sat
  const isWithinDays = (s: DiscoverySession, d: number) => within(s, d * DAY_MS);
  const inWeek = enriched.filter((s) => isWithinDays(s, 7));

  // Sessions This Week — overview with live counts
  const next24h = inWeek.filter((s) => isWithinDays(s, 1));
  const next3d = inWeek.filter((s) => isWithinDays(s, 3));
  push({
    id: "sessions_this_week",
    eyebrow: "Your week ahead",
    title: "Sessions this week",
    subtitle:
      `${inWeek.length} upcoming · ${next24h.length} in 24h · ${next3d.length} in 3 days`,
    accent: "emerald",
    sessions: cap(inWeek.sort(byStart), 12),
  });

  // Tonight Near You — today after 16:00, sorted by distance
  if (ctx.lat != null && ctx.lng != null) {
    push({
      id: "tonight_near_you",
      eyebrow: "Tonight near you",
      title: "Tonight near you",
      subtitle: "Closest first",
      accent: "rose",
      live: true,
      sessions: cap(
        enriched
          .filter((s) => isToday(s) && startHour(s) >= 16 && (s.distance_km ?? 99) <= 25)
          .sort(byDistance),
      ),
    });
  }

  // Weekend Football
  push({
    id: "weekend_football",
    eyebrow: "Weekend hot pick",
    title: "Weekend football",
    accent: "gold",
    sessions: cap(
      inWeek
        .filter((s) => isWeekend(s) && /football|futsal|soccer/.test(sportSlug(s) + sportName(s)))
        .sort(byStart),
    ),
  });

  // Thursday Futsal
  push({
    id: "thursday_futsal",
    eyebrow: "Thursday nights",
    title: "Thursday futsal",
    accent: "violet",
    sessions: cap(
      inWeek
        .filter((s) => startDOW(s) === 4 && /futsal|football|soccer/.test(sportSlug(s) + sportName(s)))
        .sort(byStart),
    ),
  });

  // Friday Night Games
  push({
    id: "friday_night",
    eyebrow: "Friday night lights",
    title: "Friday night games",
    accent: "gold",
    sessions: cap(
      inWeek.filter((s) => startDOW(s) === 5 && startHour(s) >= 18).sort(byStart),
    ),
  });

  // Starting Tomorrow
  push({
    id: "starting_tomorrow",
    eyebrow: "Starts tomorrow",
    title: "Starting tomorrow",
    accent: "sky",
    sessions: cap(enriched.filter(isTomorrow).sort(byStart)),
  });

  // After Work Sessions (this week, weekday 18-22)
  push({
    id: "after_work_week",
    eyebrow: "Wind down",
    title: "After work this week",
    accent: "emerald",
    sessions: cap(
      inWeek
        .filter((s) => {
          const d = startDOW(s);
          const h = startHour(s);
          return d >= 1 && d <= 5 && h >= 18 && h <= 22;
        })
        .sort(byStart),
    ),
  });

  // Popular This Week
  push({
    id: "popular_week",
    eyebrow: "Most joined",
    title: "Popular this week",
    accent: "rose",
    sessions: cap(
      inWeek.filter((s) => (s.joined_count ?? 0) >= 3).sort(byPopularity),
    ),
  });

  // Almost Full This Week
  push({
    id: "almost_full_week",
    eyebrow: "Filling fast",
    title: "Almost full this week",
    subtitle: "Lock your spot before it's gone",
    accent: "rose",
    sessions: cap(
      inWeek
        .filter(
          (s) => s.energy_tags?.includes("almost_full") || s.energy_tags?.includes("last_spots"),
        )
        .sort(byPopularity),
    ),
  });

  // Trending Around You — within 25km, popular
  if (ctx.lat != null && ctx.lng != null) {
    push({
      id: "trending_around",
      eyebrow: "Trending around you",
      title: "Trending around you",
      accent: "violet",
      sessions: cap(
        inWeek
          .filter((s) => (s.distance_km ?? 99) <= 25 && (s.joined_count ?? 0) >= 2)
          .sort((a, b) => byPopularity(a, b) || byDistance(a, b)),
      ),
    });
  }

  // Your Weekly Routine — preferred hours + favorite sports
  if (ctx.preferredHours.length > 0 || ctx.favoriteSportIds.length > 0) {
    push({
      id: "weekly_routine",
      eyebrow: "Your routine",
      title: "Your weekly routine",
      subtitle: "Based on when you usually play",
      accent: "emerald",
      sessions: cap(
        inWeek
          .filter((s) => {
            const matchHour =
              ctx.preferredHours.length === 0 ||
              ctx.preferredHours.some((h) => Math.abs(startHour(s) - h) <= 1);
            const matchSport =
              ctx.favoriteSportIds.length === 0 ||
              (s.sport_id ? ctx.favoriteSportIds.includes(s.sport_id) : false);
            return matchHour && matchSport;
          })
          .sort(byStart),
      ),
    });
  }

  // Recommended For You (this week)
  if (ctx.favoriteSportIds.length > 0) {
    push({
      id: "recommended_week",
      eyebrow: "For you",
      title: "Recommended this week",
      accent: "gold",
      sessions: cap(
        inWeek
          .filter(
            (s) =>
              s.sport_id &&
              ctx.favoriteSportIds.includes(s.sport_id) &&
              (ctx.lat == null || (s.distance_km ?? 99) <= 25),
          )
          .sort((a, b) => byDistance(a, b) || byStart(a, b)),
      ),
    });
  }

  // Friends Playing This Week — proxy: favorite venues you've played at
  if (ctx.favoriteVenues.length > 0) {
    const fav = new Set(ctx.favoriteVenues.map((v) => v.toLowerCase()));
    push({
      id: "friends_playing_week",
      eyebrow: "Familiar faces",
      title: "Players you've met this week",
      subtitle: "At venues you've played",
      accent: "violet",
      sessions: cap(
        inWeek
          .filter((s) => s.venue_name && fav.has(s.venue_name.toLowerCase()))
          .sort(byStart),
      ),
    });
  }

  // Beginner Sessions This Week
  push({
    id: "beginner_week",
    eyebrow: "Welcoming",
    title: "Beginner sessions this week",
    accent: "sky",
    sessions: cap(
      inWeek.filter((s) => s.min_skill === "beginner").sort(byStart),
    ),
  });

  // Competitive Games This Week (already exists as competitive_week earlier — skip duplicate)

  // Weekday-aware priority nudges: prioritize 2-3 days ahead.
  // Adds a contextual rail when "weekend is near" (Wed-Fri).
  if (todayDOW >= 3 && todayDOW <= 5) {
    push({
      id: "weekend_incoming",
      eyebrow: "Weekend incoming",
      title: "Lock your weekend games",
      subtitle: "Sat & Sun — going fast",
      accent: "gold",
      sessions: cap(
        inWeek
          .filter((s) => {
            const d = startDOW(s);
            return d === 6 || d === 0;
          })
          .sort((a, b) => byPopularity(a, b) || byStart(a, b)),
      ),
    });
  }

  return sections;
}

/**
 * Build a personalized one-liner for the hero. Deterministic fallback when
 * no AI is available.
 */
export function deterministicHeadline(
  ctx: UserContext,
  enriched: DiscoverySession[],
  now: Date = new Date(),
): string {
  const tonight = enriched.filter((s) => {
    const t = new Date(s.start_at).getTime() - now.getTime();
    return t > 0 && t <= 12 * HOUR_MS;
  });
  const near = enriched.filter((s) => (s.distance_km ?? 99) <= 5);
  if (tonight.length >= 3 && near.length >= 1) {
    return `${tonight.length} sessions tonight — ${near.length} within 5 km of you.`;
  }
  if (near.length >= 1) {
    const closest = [...near].sort((a, b) => (a.distance_km ?? 99) - (b.distance_km ?? 99))[0];
    return `${closest.sports?.name ?? "A game"} ${closest.distance_km?.toFixed(1)} km away — starts ${formatRelative(closest.start_at, now)}.`;
  }
  if (tonight.length >= 1) {
    return `${tonight.length} session${tonight.length > 1 ? "s" : ""} happening tonight.`;
  }
  return "Sports are warming up around you.";
}

function formatRelative(iso: string, now: Date): string {
  const ms = new Date(iso).getTime() - now.getTime();
  const mins = Math.round(ms / 60_000);
  if (mins < 60) return `in ${mins} min`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `in ${hrs}h`;
  const days = Math.round(hrs / 24);
  return `in ${days}d`;
}
