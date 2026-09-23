/**
 * Client-facing canonical prayer service — a thin wrapper over the single
 * `getPrayerTimes` server function.
 *
 * All prayer surfaces (Deen, PremiumSessionMap, PrayerContextPanel,
 * upcoming session cards, Home widgets) MUST use one of:
 *   - this `getCanonicalPrayerTimes` helper (client-side callers), or
 *   - `getPrayerTimes` directly with `useServerFn` / `useQuery`
 *     (also client), or
 *   - `composeCanonicalTimings` from `prayer-canonical.server.ts`
 *     (server-only callers, e.g. rsvp reminder engine).
 *
 * Do NOT reintroduce direct calls to JAKIM / MUIS / Diyanet / AlAdhan from
 * any component or route — those live behind the composer above.
 *
 * Pure `resolvePrayerAuthorityPlan` remains exported for unit tests and
 * anywhere the UI needs to describe *what* authority would be tried
 * without actually fetching.
 */
import {
  isLikelySingapore,
  resolveDiyanetDistrict,
  resolveJakimZone,
  resolvePrayerMethod,
  type DiyanetDistrict,
  type JakimZone,
  type PrayerMethod,
} from "@/lib/prayer-reference";
import { browserLocalDateKey } from "@/lib/time-zone";
import { getPrayerTimes } from "@/lib/prayer-times.functions";

export type PrayerAuthority =
  | { kind: "official"; label: string; sublabel: string }
  | { kind: "calculated"; method: PrayerMethod };

export type CanonicalPrayerTimings = {
  Fajr: string;
  Dhuhr: string;
  Asr: string;
  Maghrib: string;
  Isha: string;
};

export type CanonicalPrayerResult = {
  timings: CanonicalPrayerTimings;
  prayers: import("@/lib/prayer-times.functions").PrayerTime[];
  timezone: string | null;
  date: string;
  authority: PrayerAuthority;
  fetchedAt: number;
  /** True when an official authority was expected but every attempt failed
   * → the result is a calculated fallback and UIs should show "Estimated". */
  estimated?: boolean;
};

export type PrayerAuthorityPlan = {
  attempts: Array<
    | { kind: "jakim"; zone: JakimZone; timezone: "Asia/Kuala_Lumpur" }
    | { kind: "muis"; timezone: "Asia/Singapore" }
    | { kind: "diyanet"; district: DiyanetDistrict; timezone: "Europe/Istanbul" }
  >;
  fallback: PrayerMethod;
};

/** Pure authority-plan resolver — safe to unit-test in isolation. */
export function resolvePrayerAuthorityPlan(lat: number, lng: number): PrayerAuthorityPlan {
  const attempts: PrayerAuthorityPlan["attempts"] = [];
  const jakim = resolveJakimZone(lat, lng);
  if (jakim) attempts.push({ kind: "jakim", zone: jakim, timezone: "Asia/Kuala_Lumpur" });
  if (isLikelySingapore(lat, lng)) attempts.push({ kind: "muis", timezone: "Asia/Singapore" });
  const tr = resolveDiyanetDistrict(lat, lng);
  if (tr) attempts.push({ kind: "diyanet", district: tr, timezone: "Europe/Istanbul" });
  return { attempts, fallback: resolvePrayerMethod(lat, lng) };
}

/**
 * Pure, deterministic React-Query cache key for canonical prayer results.
 * Any change to venue coords (~110m granularity), timezone, or local date
 * MUST produce a distinct key so no stale official/calculated result is
 * ever reused across:
 *   - venue relocations (different lat/lng)
 *   - cross-border movement (different timezone / authority region)
 *   - local midnight rollovers (different YYYY-MM-DD in venue tz)
 *
 * Keep this pure — no `new Date()` calls without an explicit `at` — so the
 * cache-invalidation test suite can pin time and assert key stability.
 */
export function buildCanonicalPrayerCacheKey(input: {
  lat: number;
  lng: number;
  at: Date | string | number;
  timezone?: string | null;
}): readonly (string | number)[] {
  const rlat = Math.round(input.lat * 1000) / 1000;
  const rlng = Math.round(input.lng * 1000) / 1000;
  const d = new Date(input.at);
  const valid = Number.isNaN(d.getTime()) ? new Date(0) : d;
  const tz = input.timezone ?? "UTC";
  let localDate: string;
  try {
    localDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(valid);
  } catch {
    localDate = valid.toISOString().slice(0, 10);
  }
  return ["prayer-canonical", rlat, rlng, tz, localDate] as const;
}

/**
 * Composed client-side helper. Delegates to `getPrayerTimes` (single
 * server endpoint) which internally runs `composeCanonicalTimings`.
 */
export async function getCanonicalPrayerTimes(input: {
  lat: number;
  lng: number;
  at?: Date | string | null;
  signal?: AbortSignal;
}): Promise<CanonicalPrayerResult> {
  const ref = input.at ? new Date(input.at) : new Date();
  const validRef = Number.isNaN(ref.getTime()) ? new Date() : ref;
  // DEF-07: anchor "today" on the browser-local calendar date, not the UTC
  // date. The server re-derives the venue-local day from this anchor at noon
  // UTC, which lands on the same venue day for every packet zone — while a
  // UTC-sliced anchor is already yesterday for ~8h each MYT morning.
  const isoDate = input.at
    ? validRef.toISOString().slice(0, 10)
    : browserLocalDateKey(validRef);
  const result = await getPrayerTimes({
    data: { lat: input.lat, lng: input.lng, date: isoDate },
  } as any);
  const timings: CanonicalPrayerTimings = {
    Fajr: result.prayers.find((p) => p.key === "fajr")?.time ?? "--:--",
    Dhuhr: result.prayers.find((p) => p.key === "dhuhr")?.time ?? "--:--",
    Asr: result.prayers.find((p) => p.key === "asr")?.time ?? "--:--",
    Maghrib: result.prayers.find((p) => p.key === "maghrib")?.time ?? "--:--",
    Isha: result.prayers.find((p) => p.key === "isha")?.time ?? "--:--",
  };
  return {
    timings,
    prayers: result.prayers,
    timezone: result.timezone,
    date: result.date,
    authority: result.authority,
    fetchedAt: result.fetchedAt,
    ...((result as any).estimated ? { estimated: true } : {}),
  };
}
