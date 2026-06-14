/**
 * Weekly Recap push (ABSORBS the deferred near-miss push from 2.3 —
 * ONE weekly notification, not two).
 *
 * Cadence: scheduled hourly by pg_cron. Each tick figures out which
 * timezones currently have local time ≈ Sunday 20:00 and only sends to
 * users in those timezones. This delivers "Sunday 8pm local" without a
 * single global UTC blast.
 *
 * Active users only: skip anyone with 0 XP AND 0 attended sessions in
 * the last 7 days. Inactive re-engagement is out of scope.
 *
 * Idempotent: dedupe via `enqueueNotification`'s `dedupKey` set to
 * `weekly_recap:{YYYY-WW}` — the central RPC ensures one delivery per
 * user per ISO week, even if the hook runs many times.
 *
 * Preferences respected end-to-end by the central enqueue path:
 *   - notif_<category> opt-outs
 *   - notif_minimal_mode (skipped — recap is not a critical category)
 *   - notif_digest_mode
 *   - notif_quiet_start / notif_quiet_end (quiet hours)
 *   - daily caps, cooldowns, engagement-decay suppression
 *
 * READ-ONLY: award_xp, all XP triggers, REWARDS, reward_unlocks, levelFromXp.
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { enqueueNotification } from "@/lib/notify.server";
import { levelFromXp } from "@/lib/xp-utils";

export const Route = createFileRoute("/api/public/hooks/weekly-recap")({
  server: {
    handlers: {
      POST: async (ctx: { request: Request }) => {
          const r = await requireCronAuth(ctx.request);
          if (r) return r;
          return handler();
        },
    },
  },
});

const NEAR_MISS_THRESHOLD = 80;

// ISO week label: 2026-W24 — used as the dedupe key.
function isoWeekLabel(d = new Date()) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = (t.getUTCDay() + 6) % 7; // Mon=0
  t.setUTCDate(t.getUTCDate() - dayNum + 3); // Thursday of this week
  const firstThu = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  const firstDayNum = (firstThu.getUTCDay() + 6) % 7;
  firstThu.setUTCDate(firstThu.getUTCDate() - firstDayNum + 3);
  const week =
    1 + Math.round((t.getTime() - firstThu.getTime()) / (7 * 24 * 60 * 60 * 1000));
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

// Format the user's local Sunday-8pm gate. Returns {dow, hour} in the
// given IANA timezone, computed from the current instant.
function localPartsFor(tz: string, now: Date): { dow: number; hour: number } | null {
  try {
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      weekday: "short",
      hour: "numeric",
      hour12: false,
    });
    const parts = fmt.formatToParts(now);
    const wk = parts.find((p) => p.type === "weekday")?.value ?? "";
    const hr = parseInt(parts.find((p) => p.type === "hour")?.value ?? "0", 10);
    const dowMap: Record<string, number> = {
      Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
    };
    if (!(wk in dowMap)) return null;
    return { dow: dowMap[wk], hour: hr };
  } catch {
    return null;
  }
}

async function handler() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const now = new Date();
  const weekLabel = isoWeekLabel(now);
  const sinceIso = new Date(now.getTime() - 7 * 24 * 3600 * 1000).toISOString();

  // 1) Pull candidate users: anyone with a timezone configured. We filter
  //    to "currently Sunday 20:00 local" in JS.
  const { data: candidates, error: candErr } = await supabaseAdmin
    .from("profiles_private")
    .select("id,reminder_timezone")
    .not("reminder_timezone", "is", null)
    .limit(50_000);

  if (candErr) {
    console.error("[weekly-recap] candidate select failed", candErr);
    return Response.json({ ok: false, error: candErr.message }, { status: 500 });
  }

  const dueUserIds: string[] = [];
  for (const row of candidates ?? []) {
    const tz = (row as any).reminder_timezone as string | null;
    if (!tz) continue;
    const local = localPartsFor(tz, now);
    if (!local) continue;
    // Sunday 20:00 local (any minute of that hour — cron runs hourly).
    if (local.dow === 0 && local.hour === 20) dueUserIds.push((row as any).id);
  }

  if (dueUserIds.length === 0) {
    return Response.json({ ok: true, weekLabel, candidates: candidates?.length ?? 0, due: 0, sent: 0 });
  }

  // 2) Per-user weekly aggregation (XP, sessions, level, active days)
  let sent = 0;
  let skippedInactive = 0;
  let skippedPrefs = 0;

  for (const userId of dueUserIds) {
    // XP this week + total XP + real streak (8.1: source of truth = user_streaks)
    const [{ data: weekXp }, { data: totalXp }, { data: streakRow }] = await Promise.all([
      supabaseAdmin
        .from("xp_events")
        .select("amount")
        .eq("user_id", userId)
        .gte("created_at", sinceIso),
      supabaseAdmin
        .from("xp_events")
        .select("amount")
        .eq("user_id", userId),
      supabaseAdmin
        .from("user_streaks")
        .select("current_days")
        .eq("user_id", userId)
        .maybeSingle(),
    ]);

    const xpThisWeek = (weekXp ?? []).reduce((n: number, r: any) => n + (r.amount ?? 0), 0);
    const totalXpSum = (totalXp ?? []).reduce((n: number, r: any) => n + (r.amount ?? 0), 0);
    const streakDays = (streakRow as any)?.current_days ?? 0;

    // Sessions attended this week
    const { count: sessionCount } = await supabaseAdmin
      .from("session_participants")
      .select("session_id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("status", "attended")
      .gte("joined_at", sinceIso);

    const sessions = sessionCount ?? 0;

    // Active gate
    if (xpThisWeek === 0 && sessions === 0) {
      skippedInactive++;
      continue;
    }

    const { level, xpIntoLevel, xpForNext } = levelFromXp(totalXpSum);
    const remaining = Math.max(0, xpForNext - xpIntoLevel);
    const nextLevel = level + 1;
    const isNearMiss = remaining > 0 && remaining <= NEAR_MISS_THRESHOLD;

    const tail = isNearMiss
      ? ` — just ${remaining} XP to Level ${nextLevel}, one session away!`
      : ` — ${remaining} XP to Level ${nextLevel}.`;

    const title = "Your week on ILWIR";
    const body =
      `${xpThisWeek} XP · ${sessions} session${sessions === 1 ? "" : "s"}` +
      ` · streak ${streakDays}🔥${tail}`;

    const res = await enqueueNotification({
      userId,
      category: "achievement",
      type: "weekly_recap",
      title,
      body,
      link: "/profile",
      dedupKey: `weekly_recap:${weekLabel}`,
      priority: 5,
      metadata: {
        week: weekLabel,
        xp: xpThisWeek,
        sessions,
        streak_days: streakDays,
        level,
        next_level: nextLevel,
        remaining_xp: remaining,
        near_miss: isNearMiss,
      },
    });

    if (res.sent) sent++;
    else skippedPrefs++;
  }

  return Response.json({
    ok: true,
    weekLabel,
    candidates: candidates?.length ?? 0,
    due: dueUserIds.length,
    sent,
    skippedInactive,
    skippedPrefs,
  });
}
