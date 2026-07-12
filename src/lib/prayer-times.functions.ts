/**
 * `getPrayerTimes` — the canonical server function for coordinate + city
 * prayer times.
 *
 * Coord-mode delegates to `composeCanonicalTimings` (JAKIM → MUIS →
 * Diyanet-mirror → AlAdhan). City-mode uses AlAdhan with Muslim World
 * League (there is no coordinate to resolve a regional authority). The
 * result always includes an `authority` field so every UI can render the
 * same label without re-implementing the resolution.
 *
 * Deprecation guard: NEVER re-introduce ad-hoc prayer-fetch logic in a
 * route or component. If a new surface needs prayer times, call
 * `getPrayerTimes` (or the thin client wrapper `getCanonicalPrayerTimes`).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { PrayerMethod } from "@/lib/prayer-reference";

export type PrayerAuthority =
  | { kind: "official"; label: string; sublabel: string }
  | { kind: "calculated"; method: PrayerMethod };

export type PrayerName = "fajr" | "dhuhr" | "asr" | "maghrib" | "isha";

export type PrayerTime = { key: PrayerName; label: string; time: string };

export type PrayerTimesResult = {
  prayers: PrayerTime[];
  date: string; // YYYY-MM-DD (venue-local when coords resolved a timezone)
  source: { mode: "coords" | "city"; lat?: number; lng?: number; city?: string; country?: string };
  method: PrayerMethod;
  /**
   * Canonical authority attribution. Coord-mode may return `{ kind: "official" }`
   * (JAKIM / MUIS) or `{ kind: "calculated" }`. City-mode is always calculated.
   * UI rules: render "<label> · <sublabel>" for official, and
   * "Calculation reference · <method.name>" for calculated. Never render
   * the word "official" in any other case.
   */
  authority: PrayerAuthority;
  /** Venue IANA timezone from the authoritative source, when available. */
  timezone: string | null;
  /** Epoch ms of the successful fetch. Used for freshness display. */
  fetchedAt: number;
  /** True only when an official authority was expected (e.g. JAKIM in
   * Malaysia) but every attempt failed → the result is a calculated
   * fallback and the UI should show "Estimated". */
  estimated?: boolean;
};

const LABELS: Record<PrayerName, string> = {
  fajr: "Fajr",
  dhuhr: "Dhuhr",
  asr: "Asr",
  maghrib: "Maghrib",
  isha: "Isha",
};

function toAladhanDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}-${m}-${y}`;
}

function clean(t: string | undefined): string {
  if (!t) return "--:--";
  return t.split(" ")[0];
}

const InputSchema = z
  .object({
    lat: z.number().finite().min(-90).max(90).optional(),
    lng: z.number().finite().min(-180).max(180).optional(),
    city: z.string().trim().min(1).max(80).optional(),
    country: z.string().trim().min(1).max(80).optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  })
  .refine((v) => (typeof v.lat === "number" && typeof v.lng === "number") || !!v.city, {
    message: "Provide lat+lng or city",
  });

export const getPrayerTimes = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => InputSchema.parse(d))
  .handler(async ({ data }): Promise<PrayerTimesResult> => {
    // Coord-mode: delegate to the single canonical composer.
    if (typeof data.lat === "number" && typeof data.lng === "number") {
      const { composeCanonicalTimings } = await import("@/lib/prayer-canonical.server");
      const at = data.date ? new Date(`${data.date}T12:00:00Z`) : new Date();
      const result = await composeCanonicalTimings({ lat: data.lat, lng: data.lng, at });
      const prayers: PrayerTime[] = [
        { key: "fajr", label: LABELS.fajr, time: result.timings.Fajr },
        { key: "dhuhr", label: LABELS.dhuhr, time: result.timings.Dhuhr },
        { key: "asr", label: LABELS.asr, time: result.timings.Asr },
        { key: "maghrib", label: LABELS.maghrib, time: result.timings.Maghrib },
        { key: "isha", label: LABELS.isha, time: result.timings.Isha },
      ];
      const method: PrayerMethod =
        result.authority.kind === "calculated"
          ? result.authority.method
          : { id: 17, name: result.authority.label };
      return {
        prayers,
        date: result.date,
        source: { mode: "coords", lat: data.lat, lng: data.lng },
        method,
        authority: result.authority,
        timezone: result.timezone,
        fetchedAt: result.fetchedAt,
        ...(result.estimated ? { estimated: true } : {}),
      };
    }

    // City-mode: no coords → Muslim World League calculation reference only.
    const iso = data.date ?? new Date().toISOString().slice(0, 10);
    const dateParam = toAladhanDate(iso);
    const method: PrayerMethod = { id: 3, name: "Muslim World League" };
    const city = encodeURIComponent(data.city!);
    const country = encodeURIComponent(data.country ?? "");
    const url = `https://api.aladhan.com/v1/timingsByCity/${dateParam}?city=${city}&country=${country}&method=${method.id}`;
    let res: Response;
    try {
      res = await fetch(url, { headers: { accept: "application/json" } });
    } catch {
      throw new Error("Prayer-time service is unreachable. Please try again.");
    }
    if (!res.ok) throw new Error(`Could not load prayer times (status ${res.status}).`);
    const json: any = await res.json().catch(() => null);
    const timings = json?.data?.timings;
    if (!timings) throw new Error("Prayer times unavailable for this location.");
    const tz: string | null = json?.data?.meta?.timezone ?? null;
    const prayers: PrayerTime[] = [
      { key: "fajr", label: LABELS.fajr, time: clean(timings.Fajr) },
      { key: "dhuhr", label: LABELS.dhuhr, time: clean(timings.Dhuhr) },
      { key: "asr", label: LABELS.asr, time: clean(timings.Asr) },
      { key: "maghrib", label: LABELS.maghrib, time: clean(timings.Maghrib) },
      { key: "isha", label: LABELS.isha, time: clean(timings.Isha) },
    ];
    return {
      prayers,
      date: iso,
      source: { mode: "city", city: data.city, country: data.country },
      method,
      authority: { kind: "calculated", method },
      timezone: tz,
      fetchedAt: Date.now(),
    };
  });
