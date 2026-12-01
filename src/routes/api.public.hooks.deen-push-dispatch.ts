/**
 * R159 / R160 / R164 — Closed-App Deen FCM Push Dispatcher (scheduled every 5 minutes via pg_cron).
 *
 * R164 Root-Cause Overhaul:
 *  - Eliminates hardcoded KL 23:55 fake closing windows; resolves real location-based
 *    solar windows via `composeCanonicalTimings` (JAKIM / MUIS / AlAdhan) cached per
 *    (rounded lat,lng,date) per run.
 *  - Computes true Islamic Midnight = midpoint(Maghrib, nextDayFajr) (handles midnight
 *    rollover cleanly, e.g. ~00:21 AM in KL) OR nextDayFajr when `isha_closing_rule = 'fajr'`.
 *  - Skips any prayer already logged in `public.prayer_logs` for (user_id, prayer_date).
 *  - Respects `profiles_private.notif_quiet_start` / `notif_quiet_end` and `notif_silent_prayer`.
 *  - Bounds `ttlSeconds = Math.min(remainingSec, 900)`, drops when `remainingSec <= 60`,
 *    sets collapse `tag` and `expiresAtMs` so SW silently drops late queued pushes.
 */
import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { notifyUser } from "@/lib/notify.server";
import { fcmConfigStatus } from "@/lib/fcm.server";
import { composeCanonicalTimings, type CanonicalTimings } from "@/lib/prayer-canonical.server";
import { isInQuietHours } from "@/lib/quiet-hours";

export type IshaClosingRule = "islamic_midnight" | "fajr";

export interface PrayerClosingWindow {
  key: "fajr" | "dhuhr" | "asr" | "maghrib" | "isha";
  label: string;
  /** Minutes since local midnight [0, 1439] */
  closesAtMin: number;
  /** Formatted 12h display string, e.g. "12:21 AM" */
  closesAtDisplay: string;
  /** Whether the closing boundary rolls past midnight into the next civil day (e.g. Isha 00:21 AM) */
  rollsPastMidnight: boolean;
}

const CITY_COORD_FALLBACKS: Record<string, { lat: number; lng: number }> = {
  "kuala lumpur": { lat: 3.139, lng: 101.6869 },
  "petaling jaya": { lat: 3.1073, lng: 101.6067 },
  "shah alam": { lat: 3.0733, lng: 101.5185 },
  "subang jaya": { lat: 3.0438, lng: 101.5806 },
  "cyberjaya": { lat: 2.9213, lng: 101.6559 },
  "putrajaya": { lat: 2.9264, lng: 101.6964 },
  "johor bahru": { lat: 1.4927, lng: 103.7414 },
  "penang": { lat: 5.4141, lng: 100.3288 },
  "george town": { lat: 5.4141, lng: 100.3288 },
  "kota kinabalu": { lat: 5.9804, lng: 116.0735 },
  "kuching": { lat: 1.5533, lng: 110.3592 },
  "singapore": { lat: 1.3521, lng: 103.8198 },
  "jakarta": { lat: -6.2088, lng: 106.8456 },
  "london": { lat: 51.5072, lng: -0.1276 },
  "riyadh": { lat: 24.7136, lng: 46.6753 },
  "dubai": { lat: 25.2048, lng: 55.2708 },
};

function getLocalClock(now: Date, tz: string): { dateKey: string; hhmm: string; minutesOfDay: number; zone: string } {
  let zone = "Asia/Kuala_Lumpur";
  if (tz && /^[A-Za-z_]+\/[A-Za-z_+\-0-9]+$/.test(tz)) {
    try {
      Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);
      zone = tz;
    } catch {
      /* fallback to KL */
    }
  }
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const h = Number(get("hour")) % 24;
  const m = Number(get("minute"));
  return {
    zone,
    dateKey: `${get("year")}-${get("month")}-${get("day")}`,
    hhmm: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`,
    minutesOfDay: h * 60 + m,
  };
}

function parseHhmmToMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm || !/^\d{2}:\d{2}/.test(hhmm)) return null;
  const [h, m] = hhmm.slice(0, 5).split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

export function formatMinutes12h(minOfDay: number): string {
  const norm = ((Math.round(minOfDay) % 1440) + 1440) % 1440;
  const h24 = Math.floor(norm / 60);
  const m = norm % 60;
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${period}`;
}

/** R164b: Shift a YYYY-MM-DD local date key by N days without UTC off-by-1 drift. */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/** Wrap-safe 5-minute cron window check (handles 23:56..23:59 -> 00:00 wrap cleanly). */
export function isWithinFiveMinWindow(nowMin: number, targetMin: number): boolean {
  const delta = (nowMin - targetMin + 1440) % 1440;
  return delta >= 0 && delta < 5;
}

/**
 * Computes true solar closing windows from canonical prayer timings.
 * Islamic Midnight = midpoint(Maghrib, nextDayFajr) — NEVER hardcoded 23:55.
 */
export function computeSolarClosingWindows(
  timings: CanonicalTimings,
  ishaRule: IshaClosingRule = "islamic_midnight",
): PrayerClosingWindow[] {
  const fajr = parseHhmmToMinutes(timings.Fajr);
  const syuruk = parseHhmmToMinutes(timings.Syuruk) ?? (fajr != null ? fajr + 75 : null);
  const dhuhr = parseHhmmToMinutes(timings.Dhuhr);
  const asr = parseHhmmToMinutes(timings.Asr);
  const maghrib = parseHhmmToMinutes(timings.Maghrib);
  const isha = parseHhmmToMinutes(timings.Isha);

  const windows: PrayerClosingWindow[] = [];
  if (syuruk != null) {
    windows.push({
      key: "fajr",
      label: "Fajr (before Syuruk)",
      closesAtMin: syuruk,
      closesAtDisplay: formatMinutes12h(syuruk),
      rollsPastMidnight: false,
    });
  }
  if (asr != null && dhuhr != null) {
    windows.push({
      key: "dhuhr",
      label: "Dhuhr",
      closesAtMin: asr,
      closesAtDisplay: formatMinutes12h(asr),
      rollsPastMidnight: false,
    });
  }
  if (maghrib != null && asr != null) {
    windows.push({
      key: "asr",
      label: "Asr",
      closesAtMin: maghrib,
      closesAtDisplay: formatMinutes12h(maghrib),
      rollsPastMidnight: false,
    });
  }
  if (isha != null && maghrib != null) {
    windows.push({
      key: "maghrib",
      label: "Maghrib",
      closesAtMin: isha,
      closesAtDisplay: formatMinutes12h(isha),
      rollsPastMidnight: false,
    });
  }
  if (maghrib != null && fajr != null) {
    // Night duration from Maghrib to next day's Fajr
    const nightDurationMin = (fajr + 1440 - maghrib) % 1440;
    const islamicMidnightRaw = maghrib + Math.round(nightDurationMin / 2);
    const ishaClosesRaw = ishaRule === "fajr" ? fajr + 1440 : islamicMidnightRaw;
    const closesAtMin = ishaClosesRaw % 1440;
    windows.push({
      key: "isha",
      label: ishaRule === "fajr" ? "Isha (before Fajr)" : "Isha preferred window",
      closesAtMin,
      closesAtDisplay: formatMinutes12h(closesAtMin),
      rollsPastMidnight: ishaClosesRaw >= 1440,
    });
  }
  return windows;
}

function resolveUserCoords(row: any, priv: any): { lat: number; lng: number } {
  if (typeof row?.prayer_lat === "number" && typeof row?.prayer_lng === "number") {
    return { lat: row.prayer_lat, lng: row.prayer_lng };
  }
  const city = String(row?.prayer_city || priv?.preferred_city || "").trim().toLowerCase();
  if (city && CITY_COORD_FALLBACKS[city]) return CITY_COORD_FALLBACKS[city];
  return CITY_COORD_FALLBACKS["kuala lumpur"];
}

export const Route = createFileRoute("/api/public/hooks/deen-push-dispatch")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const gate = await requireCronAuth(request);
        if (gate) return gate;

        const status = fcmConfigStatus();
        if (!status.serviceAccount || !status.projectId) {
          return Response.json(
            { ok: false, skipped: true, reason: "fcm_not_configured" },
            { status: 503 },
          );
        }

        const now = new Date();
        let pushedTotal = 0;
        let checkedUsers = 0;
        let skippedAlreadyPrayed = 0;
        let skippedQuietHours = 0;
        let errorCount = 0;

        try {
          const { data: settingsRows, error: settingsErr } = await supabaseAdmin
            .from("user_deen_settings")
            .select(
              "user_id, reminders_enabled, prayer_reminder_enabled, prayer_reminder_time, dhikr_reminder_enabled, dhikr_reminder_time, dua_reminder_enabled, dua_reminder_time, prayer_closing_alert_minutes, prayer_lat, prayer_lng, prayer_city, isha_closing_rule",
            )
            .eq("reminders_enabled", true)
            .order("user_id", { ascending: true })
            .limit(400);

          if (settingsErr) throw settingsErr;
          const rows = settingsRows ?? [];
          if (rows.length === 0) {
            return Response.json({ ok: true, checkedUsers: 0, pushedTotal: 0, errorCount: 0 });
          }

          const userIds = rows.map((r: any) => r.user_id);
          const dateWindow = [
            new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10),
            now.toISOString().slice(0, 10),
            new Date(now.getTime() + 86_400_000).toISOString().slice(0, 10),
          ];
          const [{ data: tokenRows }, { data: privRows }, { data: loggedRows }] = await Promise.all([
            supabaseAdmin.from("fcm_tokens").select("user_id").in("user_id", userIds),
            supabaseAdmin
              .from("profiles_private")
              .select("id, reminder_timezone, preferred_city, notif_quiet_start, notif_quiet_end, notif_silent_prayer")
              .in("id", userIds),
            supabaseAdmin
              .from("prayer_logs")
              .select("user_id, prayer, prayer_date")
              .in("user_id", userIds)
              .in("prayer_date", dateWindow),
          ]);

          const usersWithTokens = new Set((tokenRows ?? []).map((t: any) => t.user_id));
          const privByUser = new Map<string, any>((privRows ?? []).map((p: any) => [p.id, p]));
          const loggedSet = new Set<string>(
            (loggedRows ?? []).map((l: any) => `${l.user_id}:${l.prayer_date}:${String(l.prayer).toLowerCase()}`),
          );

          // Per-run location/date cache so the 5-min cron never hammers JAKIM/AlAdhan.
          const timingsCache = new Map<string, CanonicalTimings | null>();
          const getTimings = async (lat: number, lng: number, dateKey: string): Promise<CanonicalTimings | null> => {
            const key = `${lat.toFixed(2)},${lng.toFixed(2)}:${dateKey}`;
            if (timingsCache.has(key)) return timingsCache.get(key) ?? null;
            try {
              const res = await composeCanonicalTimings({ lat, lng, at: now });
              timingsCache.set(key, res.timings);
              return res.timings;
            } catch {
              timingsCache.set(key, null);
              return null;
            }
          };

          for (const row of rows as any[]) {
            if (!usersWithTokens.has(row.user_id)) continue;
            checkedUsers += 1;
            const priv = privByUser.get(row.user_id);
            const tz = priv?.reminder_timezone || "Asia/Kuala_Lumpur";
            const local = getLocalClock(now, tz);

            if (
              priv?.notif_silent_prayer ||
              isInQuietHours(priv?.notif_quiet_start ?? null, priv?.notif_quiet_end ?? null, now, local.zone)
            ) {
              skippedQuietHours += 1;
              continue;
            }

            // 1. Daily user-configured HH:MM slots
            const slots = [
              {
                key: "prayer_tracker",
                enabled: Boolean(row.prayer_reminder_enabled),
                time: row.prayer_reminder_time,
                title: "Prayer Check-In · ILWIR Deen",
                body: "Take a calm moment to log today's prayers and protect your spiritual streak.",
              },
              {
                key: "dhikr_prompt",
                enabled: Boolean(row.dhikr_reminder_enabled),
                time: row.dhikr_reminder_time,
                title: "Morning & Evening Adhkar",
                body: "Pause for SubhanAllah, Alhamdulillah & Allahu Akbar — listen with official Sheikh recitations.",
              },
              {
                key: "sports_dua",
                enabled: Boolean(row.dua_reminder_enabled),
                time: row.dua_reminder_time,
                title: "Sports Du'a · Barakah on the Pitch",
                body: "Read your match-day du'a before heading out. No Ego. Just ILWIR.",
              },
            ];

            for (const slot of slots) {
              if (!slot.enabled) continue;
              const targetMin = parseHhmmToMinutes(slot.time);
              if (targetMin === null) continue;
              if (!isWithinFiveMinWindow(local.minutesOfDay, targetMin)) continue;

              const res = await notifyUser(row.user_id, {
                category: "deen" as any,
                title: slot.title,
                body: slot.body,
                url: "/deen",
                source: `deen.cron.${slot.key}`,
                dedupeKey: `deen_push:${row.user_id}:${local.dateKey}:${slot.key}`,
                ttlSeconds: 900,
                tag: `deen-slot-${local.dateKey}-${slot.key}`,
                expiresAtMs: now.getTime() + 900_000,
              });
              pushedTotal += res.pushed;
            }

            // 2. Real Location-Aware Prayer Closing-Soon Alert (R164)
            const leadMin = Number(row.prayer_closing_alert_minutes ?? 0);
            if (leadMin > 0 && leadMin <= 60) {
              const coords = resolveUserCoords(row, priv);
              const timings = await getTimings(coords.lat, coords.lng, local.dateKey);
              if (!timings) continue;
              const ishaRule: IshaClosingRule = row.isha_closing_rule === "fajr" ? "fajr" : "islamic_midnight";
              const windows = computeSolarClosingWindows(timings, ishaRule);

              for (const win of windows) {
                const triggerMin = (win.closesAtMin - leadMin + 1440) % 1440;
                if (!isWithinFiveMinWindow(local.minutesOfDay, triggerMin)) continue;

                // Determine which prayer_date this prayer belongs to (after midnight Isha belongs to local yesterday's prayer_date).
                const prayerDateKey =
                  win.key === "isha" && win.rollsPastMidnight && local.minutesOfDay < 360
                    ? shiftDateKey(local.dateKey, -1)
                    : local.dateKey;

                if (loggedSet.has(`${row.user_id}:${prayerDateKey}:${win.key}`)) {
                  skippedAlreadyPrayed += 1;
                  continue;
                }

                // Remaining seconds until closing boundary
                const remainingMin = (win.closesAtMin - local.minutesOfDay + 1440) % 1440;
                const remainingSec = remainingMin * 60;
                if (remainingSec <= 60 || remainingSec > (leadMin + 5) * 60) continue;

                const ttlSeconds = Math.min(remainingSec, 900);
                const expiresAtMs = now.getTime() + remainingSec * 1000;

                const res = await notifyUser(row.user_id, {
                  category: "deen" as any,
                  title: `${win.label} closes at ${win.closesAtDisplay} (~${remainingMin}m left)`,
                  body: "A gentle reminder to complete your prayer before the window closes.",
                  url: "/deen",
                  source: `deen.cron.closing_${win.key}`,
                  dedupeKey: `deen_push:${row.user_id}:${prayerDateKey}:closing_${win.key}`,
                  ttlSeconds,
                  tag: `deen-closing-${prayerDateKey}-${win.key}`,
                  expiresAtMs,
                });
                pushedTotal += res.pushed;
              }
            }
          }
        } catch {
          errorCount += 1;
        }

        return Response.json({
          ok: errorCount === 0,
          checkedUsers,
          pushedTotal,
          skippedAlreadyPrayed,
          skippedQuietHours,
          errorCount,
        });
      },
    },
  },
});
