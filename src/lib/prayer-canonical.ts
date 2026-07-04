/**
 * Canonical prayer service — the ONE entry point every ILWIR surface
 * (Deen tab, PremiumSessionMap, RSVP, future widgets) must use for
 * coordinate-based prayer times.
 *
 * Composition (client-side, calls existing `createServerFn` RPCs):
 *
 *   1. Malaysia (mapped JAKIM zone)  → official JAKIM e-Solat
 *   2. Singapore geofence            → official MUIS Singapore
 *   3. Turkey (mapped district)      → Diyanet third-party mirror (labelled
 *                                      as calculation reference, NOT official)
 *   4. Everything else / any failure → AlAdhan with a regional calculation
 *                                      method chosen by `resolvePrayerMethod`
 *
 * Authority selection is pure and unit-testable via `resolvePrayerAuthorityPlan`.
 * The label rules are strict:
 *   - `kind: "official"` renders as "<Source> · <sublabel>"
 *   - `kind: "calculated"` renders as "Calculation reference · <method>"
 * Never render "official", "JAKIM-accurate", or similar unless
 * `kind === "official"`.
 */
import {
  isLikelySingapore,
  isValidIanaTimezone,
  localDateInTz,
  resolveDiyanetDistrict,
  resolveJakimZone,
  resolvePrayerMethod,
  type DiyanetDistrict,
  type JakimZone,
  type PrayerMethod,
} from "@/lib/prayer-reference";
import { getJakimOfficialTimes } from "@/lib/prayer-jakim.functions";
import { getMuisOfficialTimes } from "@/lib/prayer-muis.functions";
import { getDiyanetOfficialTimes } from "@/lib/prayer-diyanet.functions";

export type PrayerAuthority =
  | { kind: "official"; label: string; sublabel: string }
  | { kind: "calculated"; method: PrayerMethod };

export type CanonicalPrayerTimings = {
  Fajr: string; Dhuhr: string; Asr: string; Maghrib: string; Isha: string;
};

export type CanonicalPrayerResult = {
  timings: CanonicalPrayerTimings;
  timezone: string | null;
  /** YYYY-MM-DD of the venue-local date these timings apply to. */
  date: string;
  authority: PrayerAuthority;
  fetchedAt: number;
};

export type PrayerAuthorityPlan = {
  /** Ordered list of authority attempts. The composer walks this in order. */
  attempts: Array<
    | { kind: "jakim"; zone: JakimZone; timezone: "Asia/Kuala_Lumpur" }
    | { kind: "muis"; timezone: "Asia/Singapore" }
    | { kind: "diyanet"; district: DiyanetDistrict; timezone: "Europe/Istanbul" }
  >;
  /** Always-present terminal fallback method for AlAdhan. */
  fallback: PrayerMethod;
};

/**
 * Pure authority plan for a coordinate. Callable in isolation for tests.
 * Order MUST be: JAKIM → MUIS → Diyanet-mirror → calculated fallback.
 */
export function resolvePrayerAuthorityPlan(lat: number, lng: number): PrayerAuthorityPlan {
  const attempts: PrayerAuthorityPlan["attempts"] = [];
  const jakim = resolveJakimZone(lat, lng);
  if (jakim) attempts.push({ kind: "jakim", zone: jakim, timezone: "Asia/Kuala_Lumpur" });
  if (isLikelySingapore(lat, lng)) attempts.push({ kind: "muis", timezone: "Asia/Singapore" });
  const tr = resolveDiyanetDistrict(lat, lng);
  if (tr) attempts.push({ kind: "diyanet", district: tr, timezone: "Europe/Istanbul" });
  return { attempts, fallback: resolvePrayerMethod(lat, lng) };
}

async function fetchAladhanCalculated(
  lat: number, lng: number, ref: Date, method: PrayerMethod, signal?: AbortSignal,
): Promise<CanonicalPrayerResult | null> {
  const yyyy = ref.getUTCFullYear();
  const mm = String(ref.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(ref.getUTCDate()).padStart(2, "0");
  const utcDate = `${dd}-${mm}-${yyyy}`;
  const url = `https://api.aladhan.com/v1/timings/${utcDate}?latitude=${lat}&longitude=${lng}&method=${method.id}`;
  const r = await fetch(url, { signal, headers: { accept: "application/json" } });
  if (!r.ok) return null;
  const j: any = await r.json();
  const tz: string | null = j?.data?.meta?.timezone ?? null;
  const validTz = isValidIanaTimezone(tz) ? tz : null;

  let timings = j?.data?.timings;
  let dateYmd = `${yyyy}-${mm}-${dd}`;
  if (validTz) {
    const localYmd = localDateInTz(ref, validTz);
    if (localYmd !== dateYmd) {
      const [ly, lm, ld] = localYmd.split("-");
      const r2 = await fetch(
        `https://api.aladhan.com/v1/timings/${ld}-${lm}-${ly}?latitude=${lat}&longitude=${lng}&method=${method.id}`,
        { signal, headers: { accept: "application/json" } },
      );
      if (r2.ok) {
        const j2: any = await r2.json();
        timings = j2?.data?.timings ?? timings;
        dateYmd = localYmd;
      }
    }
  }
  if (!timings) return null;
  return {
    timings: {
      Fajr: String(timings.Fajr ?? "").split(" ")[0] || "--:--",
      Dhuhr: String(timings.Dhuhr ?? "").split(" ")[0] || "--:--",
      Asr: String(timings.Asr ?? "").split(" ")[0] || "--:--",
      Maghrib: String(timings.Maghrib ?? "").split(" ")[0] || "--:--",
      Isha: String(timings.Isha ?? "").split(" ")[0] || "--:--",
    },
    timezone: validTz,
    date: dateYmd,
    authority: { kind: "calculated", method },
    fetchedAt: Date.now(),
  };
}

/**
 * Canonical composed entry point. Sequentially attempts official sources
 * per the pure plan, then falls back to AlAdhan calculated. Never throws
 * for authority-level failures — returns the calculated fallback instead.
 * Throws only if AlAdhan itself is unreachable AND no official succeeded.
 */
export async function getCanonicalPrayerTimes(input: {
  lat: number;
  lng: number;
  /** Reference instant; venue-local date is derived per attempt's timezone. */
  at?: Date | string | null;
  signal?: AbortSignal;
}): Promise<CanonicalPrayerResult> {
  const { lat, lng, signal } = input;
  const ref = input.at ? new Date(input.at) : new Date();
  const validRef = !Number.isNaN(ref.getTime()) ? ref : new Date();
  const plan = resolvePrayerAuthorityPlan(lat, lng);

  for (const attempt of plan.attempts) {
    try {
      if (attempt.kind === "jakim") {
        const target = localDateInTz(validRef, attempt.timezone);
        const off = await getJakimOfficialTimes({ data: { zone: attempt.zone.code, date: target } });
        if (off?.ok) {
          return {
            timings: off.timings,
            timezone: off.timezone,
            date: off.date,
            authority: { kind: "official", label: off.source, sublabel: `zone ${attempt.zone.code}` },
            fetchedAt: Date.now(),
          };
        }
      } else if (attempt.kind === "muis") {
        const target = localDateInTz(validRef, attempt.timezone);
        const off = await getMuisOfficialTimes({ data: { date: target } });
        if (off?.ok) {
          return {
            timings: off.timings,
            timezone: off.timezone,
            date: off.date,
            authority: { kind: "official", label: off.source, sublabel: target },
            fetchedAt: Date.now(),
          };
        }
      } else if (attempt.kind === "diyanet") {
        const target = localDateInTz(validRef, attempt.timezone);
        const off = await getDiyanetOfficialTimes({ data: { districtId: attempt.district.id, date: target } });
        if (off?.ok) {
          // Third-party mirror — surface as calculation reference, NEVER official.
          return {
            timings: off.timings,
            timezone: off.timezone,
            date: off.date,
            authority: { kind: "calculated", method: { id: 13, name: `Diyanet method · ${attempt.district.name}` } },
            fetchedAt: Date.now(),
          };
        }
      }
    } catch {
      // fall through to next attempt / calculated fallback
    }
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  }

  const calc = await fetchAladhanCalculated(lat, lng, validRef, plan.fallback, signal);
  if (!calc) throw new Error("Prayer-time service is unreachable.");
  return calc;
}
