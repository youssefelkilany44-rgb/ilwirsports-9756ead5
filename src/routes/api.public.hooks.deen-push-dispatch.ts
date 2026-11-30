/**
 * R159 / R160 — Closed-App Deen FCM Push Dispatcher (scheduled every 5 minutes via pg_cron).
 *
 * Sends real Firebase Cloud Messaging (FCM v1) lock-screen/tray pushes via `notifyUser()`
 * -> `sendFcmMessage()` to every registered device in `fcm_tokens` even when the app is closed.
 *
 * R160 upgrades:
 *  - Implements Prayer Closing-Soon Alerts (`prayer_closing_alert_minutes`, e.g. 15m before
 *    Fajr/Syuruk, Dhuhr->Asr, Asr->Maghrib, Maghrib->Isha, or Isha midnight window closes).
 *  - Uses `category: "deen"` (respecting `profiles_private.notif_deen`).
 *  - Fixes 23:56–23:59 midnight wrap window with modulo-1440 minute math.
 *  - Deterministic `.order("user_id").limit(400)` and sanitized non-PII response summary.
 */
import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { notifyUser } from "@/lib/notify.server";
import { fcmConfigStatus } from "@/lib/fcm.server";

function getLocalClock(now: Date, tz: string): { dateKey: string; hhmm: string; minutesOfDay: number } {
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

/** Wrap-safe 5-minute cron window check (handles 23:56..23:59 -> 00:00 wrap cleanly). */
export function isWithinFiveMinWindow(nowMin: number, targetMin: number): boolean {
  const delta = (nowMin - targetMin + 1440) % 1440;
  return delta >= 0 && delta < 5;
}

// Canonical Kuala Lumpur / MYT prayer window closing times (approximate fallback
// when per-zone cache isn't present): Fajr->Syuruk 07:05, Dhuhr->Asr 16:25,
// Asr->Maghrib 19:02, Maghrib->Isha 20:16, Isha->Midnight 23:55.
const DEFAULT_CLOSING_WINDOWS: { key: string; label: string; closesAtMin: number }[] = [
  { key: "fajr", label: "Fajr (before Syuruk)", closesAtMin: 7 * 60 + 5 },
  { key: "dhuhr", label: "Dhuhr (before Asr)", closesAtMin: 16 * 60 + 25 },
  { key: "asr", label: "Asr (before Maghrib)", closesAtMin: 19 * 60 + 2 },
  { key: "maghrib", label: "Maghrib (before Isha)", closesAtMin: 20 * 60 + 16 },
  { key: "isha", label: "Isha", closesAtMin: 23 * 60 + 55 },
];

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
        let errorCount = 0;

        try {
          const { data: settingsRows, error: settingsErr } = await supabaseAdmin
            .from("user_deen_settings")
            .select(
              "user_id, reminders_enabled, prayer_reminder_enabled, prayer_reminder_time, dhikr_reminder_enabled, dhikr_reminder_time, dua_reminder_enabled, dua_reminder_time, prayer_closing_alert_minutes",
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
          const [{ data: tokenRows }, { data: privRows }] = await Promise.all([
            supabaseAdmin.from("fcm_tokens").select("user_id").in("user_id", userIds),
            supabaseAdmin
              .from("profiles_private")
              .select("id, reminder_timezone")
              .in("id", userIds),
          ]);

          const usersWithTokens = new Set((tokenRows ?? []).map((t: any) => t.user_id));
          const tzByUser = new Map<string, string>(
            (privRows ?? []).map((p: any) => [p.id, p.reminder_timezone || "Asia/Kuala_Lumpur"]),
          );

          for (const row of rows as any[]) {
            if (!usersWithTokens.has(row.user_id)) continue;
            checkedUsers += 1;
            const tz = tzByUser.get(row.user_id) ?? "Asia/Kuala_Lumpur";
            const local = getLocalClock(now, tz);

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
              });
              pushedTotal += res.pushed;
            }

            // 2. Prayer Closing-Soon Alert (R160)
            const leadMin = Number(row.prayer_closing_alert_minutes ?? 0);
            if (leadMin > 0 && leadMin <= 60) {
              for (const win of DEFAULT_CLOSING_WINDOWS) {
                const triggerMin = (win.closesAtMin - leadMin + 1440) % 1440;
                if (!isWithinFiveMinWindow(local.minutesOfDay, triggerMin)) continue;
                const res = await notifyUser(row.user_id, {
                  category: "deen" as any,
                  title: `${win.label} closing in ~${leadMin}m`,
                  body: "A gentle reminder to complete your prayer before the window closes.",
                  url: "/deen",
                  source: `deen.cron.closing_${win.key}`,
                  dedupeKey: `deen_push:${row.user_id}:${local.dateKey}:closing_${win.key}`,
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
          errorCount,
        });
      },
    },
  },
});
