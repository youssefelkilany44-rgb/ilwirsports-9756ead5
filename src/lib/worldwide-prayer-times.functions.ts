/**
 * `getWorldwidePrayerTimes` — public server function behind the Deen hub's
 * worldwide prayer-times section (no account needed).
 *
 * Authority policy:
 *   - Malaysia: JAKIM e-Solat (official local timetable) via the canonical
 *     server composer, when the user keeps standard Asr and no high-latitude
 *     adjustment. If e-Solat fails we fall back to a calculated result and
 *     flag it as estimated.
 *   - Singapore: MUIS (official),
 *   - Everywhere else: AlAdhan calculated timings with the regional method
 *     from `resolvePrayerMethod` (Egyptian Survey Authority for Egypt, Umm
 *     al-Qura for Makkah, ISNA for North America, MWL for Europe/UK, ...).
 *     AlAdhan's terms (checked 27 Dec 2026, aladhan.com/credits-and-terms):
 *     free, no account, ~12 requests/second per IP, times are computed with
 *     the PrayTimes formulas and "may not be accurate by some standards" —
 *     so calculated times are NEVER labelled official. No data licence is
 *     published and commercial use is not addressed; responses are cached
 *     30 minutes in memory to stay well inside the rate limit.
 *   - If the user picks Hanafi Asr or a high-latitude rule, official
 *     timetables do not apply that rule, so the result is calculated and
 *     labelled as such.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  isLikelySingapore,
  isValidIanaTimezone,
  localDateInTz,
  resolveJakimZone,
  resolvePrayerMethod,
} from "@/lib/prayer-reference";
import { describePrayerSource, normalizeHm, type CityPrayerKey } from "@/lib/city-prayer-time";

export type WorldwidePrayerTimes = {
  prayers: { key: CityPrayerKey; time: string }[];
  sunrise: string | null;
  /** YYYY-MM-DD in the place's own timezone. */
  date: string;
  timezone: string | null;
  methodId: number | null;
  methodName: string;
  authority: "official" | "calculated";
  sourceLabel: string;
  sourceUrl: string;
  school: 0 | 1;
  latitudeAdjustment: 0 | 1 | 2 | 3;
  /** True when an official timetable was expected but failed and the numbers shown are calculated. */
  estimated: boolean;
  fetchedAt: number;
};

const InputSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  school: z.union([z.literal(0), z.literal(1)]).optional(),
  latitudeAdjustment: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).optional(),
});

const UPSTREAM_TIMEOUT_MS = 8000;
const CACHE_TTL_MS = 30 * 60 * 1000;
const CACHE_MAX = 300;
const cache = new Map<string, { at: number; value: WorldwidePrayerTimes }>();

async function fetchJson(url: string): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`Could not load prayer times (status ${res.status}).`);
    return await res.json();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Could not load")) throw error;
    throw new Error("Prayer-time service is unreachable. Please try again.");
  } finally {
    clearTimeout(timer);
  }
}

function slotsFromTimings(timings: Record<string, unknown>): { key: CityPrayerKey; time: string }[] {
  const pick = (key: string) => normalizeHm(timings?.[key], "--:--");
  return [
    { key: "fajr", time: pick("Fajr") },
    { key: "dhuhr", time: pick("Dhuhr") },
    { key: "asr", time: pick("Asr") },
    { key: "maghrib", time: pick("Maghrib") },
    { key: "isha", time: pick("Isha") },
  ];
}

type CanonicalLike = {
  timings: { Fajr: string; Syuruk?: string; Dhuhr: string; Asr: string; Maghrib: string; Isha: string };
  timezone: string | null;
  date: string;
  authority:
    | { kind: "official"; label: string; sublabel: string }
    | { kind: "calculated"; method: { id: number; name: string } };
  estimated?: boolean;
  fetchedAt: number;
};

function buildFromCanonical(
  canonical: CanonicalLike,
  school: 0 | 1,
  latitudeAdjustment: 0 | 1 | 2 | 3,
): WorldwidePrayerTimes {
  const prayers = slotsFromTimings(canonical.timings as unknown as Record<string, unknown>);
  const sunrise = normalizeHm(canonical.timings.Syuruk, "") || null;
  if (canonical.authority.kind === "official") {
    const officialLabel = `${canonical.authority.label} · ${canonical.authority.sublabel}`;
    const source = describePrayerSource({
      authority: "official",
      methodName: canonical.authority.label,
      officialLabel,
    });
    return {
      prayers,
      sunrise,
      date: canonical.date,
      timezone: canonical.timezone,
      methodId: null,
      methodName: officialLabel,
      authority: "official",
      sourceLabel: source.label,
      sourceUrl: source.url,
      school,
      latitudeAdjustment,
      estimated: false,
      fetchedAt: canonical.fetchedAt || Date.now(),
    };
  }
  const source = describePrayerSource({
    authority: "calculated",
    methodName: canonical.authority.method.name,
  });
  return {
    prayers,
    sunrise,
    date: canonical.date,
    timezone: canonical.timezone,
    methodId: canonical.authority.method.id,
    methodName: canonical.authority.method.name,
    authority: "calculated",
    sourceLabel: source.label,
    sourceUrl: source.url,
    school,
    latitudeAdjustment,
    estimated: canonical.estimated === true,
    fetchedAt: canonical.fetchedAt || Date.now(),
  };
}

async function fetchAladhanDay(input: {
  lat: number;
  lng: number;
  ymd: string;
  methodId: number;
  school: 0 | 1;
  latitudeAdjustment: 0 | 1 | 2 | 3;
}): Promise<any> {
  const [y, mo, d] = input.ymd.split("-");
  const qs = new URLSearchParams({
    latitude: String(input.lat),
    longitude: String(input.lng),
    method: String(input.methodId),
    school: String(input.school),
  });
  if (input.latitudeAdjustment > 0) {
    qs.set("latitudeAdjustmentMethod", String(input.latitudeAdjustment));
  }
  return fetchJson(`https://api.aladhan.com/v1/timings/${d}-${mo}-${y}?${qs.toString()}`);
}

export const getWorldwidePrayerTimes = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => InputSchema.parse(d))
  .handler(async ({ data }): Promise<WorldwidePrayerTimes> => {
    const school = data.school ?? 0;
    const latitudeAdjustment = data.latitudeAdjustment ?? 0;
    const tzHint = data.timezone && isValidIanaTimezone(data.timezone) ? data.timezone : null;
    const jakimZone = resolveJakimZone(data.lat, data.lng);
    const officialRegion = jakimZone !== null || isLikelySingapore(data.lat, data.lng);
    const method = resolvePrayerMethod(data.lat, data.lng);
    // Key by the resolved authority (zone / method) and the local date, so a
    // rounded coordinate bucket never borrows a neighbouring zone's timetable
    // and the no-date "today" result never survives local midnight.
    const authorityKey = officialRegion ? `official:${jakimZone ?? "sg"}` : `method:${method.id}`;
    const dateKey = data.date ?? localDateInTz(new Date(), tzHint ?? "UTC");
    const cacheKey = [
      data.lat.toFixed(3),
      data.lng.toFixed(3),
      dateKey,
      tzHint ?? "",
      school,
      latitudeAdjustment,
      authorityKey,
    ].join("|");
    const hit = cache.get(cacheKey);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
      const stillSameDay =
        Boolean(data.date) ||
        !hit.value.timezone ||
        localDateInTz(new Date(), hit.value.timezone) === hit.value.date;
      if (stillSameDay) return hit.value;
    }

    let result: WorldwidePrayerTimes | null = null;
    if (school === 0 && latitudeAdjustment === 0 && officialRegion) {
      try {
        const { composeCanonicalTimings } = await import("@/lib/prayer-canonical.server");
        const at = data.date ? new Date(`${data.date}T12:00:00Z`) : new Date();
        const canonical = await composeCanonicalTimings({ lat: data.lat, lng: data.lng, at });
        result = buildFromCanonical(canonical as unknown as CanonicalLike, school, latitudeAdjustment);
      } catch {
        result = null;
      }
    }

    if (!result) {
      let ymd = data.date ?? localDateInTz(new Date(), tzHint ?? "UTC");
      let json = await fetchAladhanDay({
        lat: data.lat,
        lng: data.lng,
        ymd,
        methodId: method.id,
        school,
        latitudeAdjustment,
      });
      const rawTz = json?.data?.meta?.timezone;
      let tz: string | null = isValidIanaTimezone(rawTz) ? rawTz : tzHint;
      if (!data.date && tz) {
        const actualDate = localDateInTz(new Date(), tz);
        if (actualDate !== ymd) {
          ymd = actualDate;
          json = await fetchAladhanDay({
            lat: data.lat,
            lng: data.lng,
            ymd,
            methodId: method.id,
            school,
            latitudeAdjustment,
          });
          const rawTz2 = json?.data?.meta?.timezone;
          tz = isValidIanaTimezone(rawTz2) ? rawTz2 : tz;
        }
      }
      const timings = json?.data?.timings;
      if (!timings) throw new Error("Prayer times unavailable for this location.");
      const metaMethod = json?.data?.meta?.method;
      const methodName =
        typeof metaMethod?.name === "string" && metaMethod.name.trim()
          ? metaMethod.name
          : method.name;
      const methodId = Number.isFinite(Number(metaMethod?.id)) ? Number(metaMethod.id) : method.id;
      const source = describePrayerSource({ authority: "calculated", methodName });
      result = {
        prayers: slotsFromTimings(timings),
        sunrise: normalizeHm(timings.Sunrise, "") || null,
        date: ymd,
        timezone: tz,
        methodId,
        methodName,
        authority: "calculated",
        sourceLabel: source.label,
        sourceUrl: source.url,
        school,
        latitudeAdjustment,
        estimated: false,
        fetchedAt: Date.now(),
      };
    }

    cache.set(cacheKey, { at: Date.now(), value: result });
    if (cache.size > CACHE_MAX) {
      const oldest = cache.keys().next().value;
      if (typeof oldest === "string") cache.delete(oldest);
    }
    return result;
  });
