/**
 * Real per-location, per-date prayer times.
 *
 * Backed by the free Aladhan API (https://aladhan.com/prayer-times-api).
 * Returns the five canonical prayers in 24h "HH:mm" form, the resolved
 * source, and the date used. Fail-soft: throws a friendly Error if the
 * upstream is down so the client can show a retry state.
 *
 * Inputs are flexible: pass `lat`+`lng` from browser geolocation, OR a
 * `city`+`country` (or just city) saved on the user profile. Date is
 * optional and defaults to today (local).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { resolvePrayerMethod, type PrayerMethod } from "@/lib/prayer-reference";

export type PrayerName = "fajr" | "dhuhr" | "asr" | "maghrib" | "isha";

export type PrayerTime = { key: PrayerName; label: string; time: string };

export type PrayerTimesResult = {
  prayers: PrayerTime[];
  date: string; // YYYY-MM-DD
  source: { mode: "coords" | "city"; lat?: number; lng?: number; city?: string; country?: string };
  /**
   * The AlAdhan calculation method actually used. Callers MUST render this
   * as `Calculation reference · <name>` — never as "official". City-mode
   * lookups fall back to Muslim World League since we can't resolve a
   * coordinate-based regional method without lat/lng.
   */
  method: PrayerMethod;
};

const LABELS: Record<PrayerName, string> = {
  fajr: "Fajr",
  dhuhr: "Dhuhr",
  asr: "Asr",
  maghrib: "Maghrib",
  isha: "Isha",
};

function toAladhanDate(iso: string): string {
  // YYYY-MM-DD -> DD-MM-YYYY
  const [y, m, d] = iso.split("-");
  return `${d}-${m}-${y}`;
}

function clean(time: string | undefined): string {
  if (!time) return "--:--";
  // Aladhan returns "HH:mm (TZ)" — strip the timezone suffix.
  return time.split(" ")[0];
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
  .refine(
    (v) => (typeof v.lat === "number" && typeof v.lng === "number") || !!v.city,
    { message: "Provide lat+lng or city" },
  );

export const getPrayerTimes = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => InputSchema.parse(d))
  .handler(async ({ data }): Promise<PrayerTimesResult> => {
    const iso = data.date ?? new Date().toISOString().slice(0, 10);
    const dateParam = toAladhanDate(iso);
    // Coordinate-driven regional method resolver. City-mode has no coords so
    // falls back to Muslim World League — never method 2 (ISNA) globally.
    const method: PrayerMethod =
      typeof data.lat === "number" && typeof data.lng === "number"
        ? resolvePrayerMethod(data.lat, data.lng)
        : { id: 3, name: "Muslim World League" };

    let url: string;
    let source: PrayerTimesResult["source"];
    if (typeof data.lat === "number" && typeof data.lng === "number") {
      url = `https://api.aladhan.com/v1/timings/${dateParam}?latitude=${data.lat}&longitude=${data.lng}&method=${method.id}`;
      source = { mode: "coords", lat: data.lat, lng: data.lng };
    } else {
      const city = encodeURIComponent(data.city!);
      const country = encodeURIComponent(data.country ?? "");
      url = `https://api.aladhan.com/v1/timingsByCity/${dateParam}?city=${city}&country=${country}&method=${method.id}`;
      source = { mode: "city", city: data.city, country: data.country };
    }

    let res: Response;
    try {
      res = await fetch(url, { headers: { accept: "application/json" } });
    } catch (e) {
      throw new Error("Prayer-time service is unreachable. Please try again.");
    }
    if (!res.ok) {
      throw new Error(`Could not load prayer times (status ${res.status}).`);
    }
    const json: any = await res.json().catch(() => null);
    const timings = json?.data?.timings;
    if (!timings) {
      throw new Error("Prayer times unavailable for this location.");
    }

    const prayers: PrayerTime[] = [
      { key: "fajr", label: LABELS.fajr, time: clean(timings.Fajr) },
      { key: "dhuhr", label: LABELS.dhuhr, time: clean(timings.Dhuhr) },
      { key: "asr", label: LABELS.asr, time: clean(timings.Asr) },
      { key: "maghrib", label: LABELS.maghrib, time: clean(timings.Maghrib) },
      { key: "isha", label: LABELS.isha, time: clean(timings.Isha) },
    ];

    return { prayers, date: iso, source, method };
  });
