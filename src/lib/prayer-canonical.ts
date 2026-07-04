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
import { getPrayerTimes } from "@/lib/prayer-times.functions";

export type PrayerAuthority =
  | { kind: "official"; label: string; sublabel: string }
  | { kind: "calculated"; method: PrayerMethod };

export type CanonicalPrayerTimings = {
  Fajr: string; Dhuhr: string; Asr: string; Maghrib: string; Isha: string;
};

export type CanonicalPrayerResult = {
  timings: CanonicalPrayerTimings;
  timezone: string | null;
  date: string;
  authority: PrayerAuthority;
  fetchedAt: number;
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
  const isoDate = validRef.toISOString().slice(0, 10);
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
    timezone: result.timezone,
    date: result.date,
    authority: result.authority,
    fetchedAt: result.fetchedAt,
  };
}
