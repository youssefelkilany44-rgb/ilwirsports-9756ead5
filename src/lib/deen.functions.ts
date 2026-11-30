import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { throwFriendlyDataError } from "@/lib/data-errors";
import { localDateInTz } from "@/lib/time-zone";
import { currentDayStreak } from "@/lib/day-streak";
import { z } from "zod";

function logDbError(scope: string, userId: string, error: any, extra?: Record<string, unknown>) {
  console.error(`[deen.${scope}] db error`, {
    userId,
    message: error?.message,
    code: error?.code,
    details: error?.details,
    hint: error?.hint,
    ...(extra ?? {}),
  });
}

const PRAYERS = ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const;
type PrayerName = (typeof PRAYERS)[number];

function todayIso(tz?: string | null): string {
  // Anchor the prayer "day" to the user's timezone (the browser's IANA zone,
  // which matches the resolved prayer authority: KL, Singapore, Istanbul…),
  // NOT the server's timezone. Defaults to Kuala Lumpur (the app's canonical
  // JAKIM zone) when the client sends nothing. On a UTC server without this,
  // the day flipped at ~8am MYT, conflating a night's Isha with the next
  // morning's Fajr and resetting "today's 5 prayers" mid-morning.
  let zone = "Asia/Kuala_Lumpur";
  if (tz && /^[A-Za-z_]+\/[A-Za-z_+\-0-9]+$/.test(tz)) {
    try {
      // Throws RangeError for unknown zones — fall back to KL.
      Intl.DateTimeFormat(undefined, { timeZone: tz }).format(new Date());
      zone = tz;
    } catch {
      /* keep KL default */
    }
  }
  return localDateInTz(new Date(), zone);
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const getDeenFeed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ timezone: z.string().max(64).optional() }).parse(d ?? {}))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const today = todayIso((data as any)?.timezone);
    const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);

    const [todayRes, weekRes, duasRes, cardsRes, bookmarksRes, settingsRes] = await Promise.all([
      supabase.from("prayer_logs").select("prayer").eq("user_id", userId).eq("prayer_date", today),
      supabase
        .from("prayer_logs")
        .select("prayer,prayer_date")
        .eq("user_id", userId)
        .gte("prayer_date", since),
      supabase
        .from("duas")
        .select("id,slug,title,arabic,transliteration,meaning,category,audio_url,created_at")
        .order("created_at", { ascending: false }),
      supabase
        .from("quran_cards")
        .select("id,ayah_ref,arabic,translation,reflection,theme")
        .order("created_at", { ascending: false }),
      supabase.from("dua_bookmarks").select("dua_id").eq("user_id", userId),
      supabase.from("user_deen_settings").select("*").eq("user_id", userId).maybeSingle(),
    ]);

    const todayPrayers = new Set<string>((todayRes.data ?? []).map((r: any) => r.prayer));

    const byDate = new Map<string, Set<string>>();
    for (const row of weekRes.data ?? []) {
      const s = byDate.get(row.prayer_date) ?? new Set();
      s.add(row.prayer);
      byDate.set(row.prayer_date, s);
    }

    // Consecutive days (ending today, or yesterday if today isn't complete yet)
    // where all 5 prayers were logged. KL-anchored + server-tz-independent.
    const streak = currentDayStreak(today, (key) => (byDate.get(key)?.size ?? 0) === 5);

    const weekly: { date: string; count: number; hasLog: boolean }[] = [];
    const monthly: { date: string; count: number; hasLog: boolean }[] = [];
    const d = new Date(today + "T00:00:00Z");
    for (let i = 29; i >= 0; i--) {
      const c = new Date(d.getTime() - i * 86_400_000);
      const key = c.toISOString().slice(0, 10);
      const entry = {
        date: key,
        count: byDate.get(key)?.size ?? 0,
        hasLog: byDate.has(key),
      };
      monthly.push(entry);
      if (i <= 6) weekly.push(entry);
    }

    // Ensure settings row exists.
    let settings = settingsRes.data;
    if (!settings) {
      const { data } = await supabase
        .from("user_deen_settings")
        .insert({ user_id: userId })
        .select("*")
        .single();
      settings = data;
    }

    return {
      today,
      prayers: PRAYERS.map((p) => ({ key: p, done: todayPrayers.has(p) })),
      streak,
      weekly,
      monthly,
      duas: duasRes.data ?? [],
      cards: cardsRes.data ?? [],
      bookmarks: (bookmarksRes.data ?? []).map((r: any) => r.dua_id) as string[],
      settings: settings ?? {
        dhikr_count: 0,
        dhikr_target: 33,
        reminders_enabled: true,
        prayer_reminder_time: "05:30",
        dhikr_reminder_time: "07:00",
        dua_reminder_time: "17:00",
        prayer_reminder_enabled: true,
        dhikr_reminder_enabled: true,
        dua_reminder_enabled: true,
        haptic_enabled: true,
        dua_swipe_sensitivity: "medium",
        last_dua_index: 0,
        last_dua_category: "all",
      },
    };
  });

/**
 * Public Deen library for signed-out visitors and crawlers (FR-016-33).
 *
 * Reads ONLY the two shared content tables (duas, quran_cards) with the same
 * public columns getDeenFeed selects. No user id, no prayer logs, bookmarks,
 * settings, streaks or dhikr counts — worship data stays private.
 *
 * RLS on duas / quran_cards grants SELECT to `authenticated` only
 * (migration 20260510100008 "duas read" / "quran read"), so anon cannot read
 * them. The service-role client is used for these two library tables only,
 * with an explicit column list; it is imported lazily so it never enters the
 * client bundle.
 */
export const getPublicDeenContent = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  try {
    const [duasRes, cardsRes] = await Promise.all([
      supabaseAdmin
        .from("duas")
        .select("id,slug,title,arabic,transliteration,meaning,category,audio_url,created_at")
        .order("created_at", { ascending: false })
        .limit(60),
      supabaseAdmin
        .from("quran_cards")
        .select("id,ayah_ref,arabic,translation,reflection,theme")
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
    if (duasRes.error) console.error("[deen.getPublicDeenContent] duas", duasRes.error.message);
    if (cardsRes.error) console.error("[deen.getPublicDeenContent] cards", cardsRes.error.message);
    return { duas: duasRes.data ?? [], cards: cardsRes.data ?? [] };
  } catch (e) {
    console.error("[deen.getPublicDeenContent] failed", (e as Error)?.message);
    return { duas: [], cards: [] };
  }
});

export const togglePrayer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        prayer: z.enum(PRAYERS),
        done: z.boolean(),
        timezone: z.string().max(64).optional(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const today = todayIso((data as any)?.timezone);
    if (data.done) {
      const { error } = await supabase
        .from("prayer_logs")
        .upsert(
          { user_id: userId, prayer: data.prayer as PrayerName, prayer_date: today },
          { onConflict: "user_id,prayer,prayer_date", ignoreDuplicates: true },
        );
      if (error && !String(error.message).includes("duplicate")) {
        logDbError("togglePrayer.insert", userId, error, { prayer: data.prayer, date: today });
        throwFriendlyDataError("prayer_logs", error);
      }
    } else {
      const { error } = await supabase
        .from("prayer_logs")
        .delete()
        .eq("user_id", userId)
        .eq("prayer", data.prayer)
        .eq("prayer_date", today);
      if (error) {
        logDbError("togglePrayer.delete", userId, error, { prayer: data.prayer, date: today });
        throwFriendlyDataError("prayer_logs", error);
      }
    }
    return { ok: true };
  });

export const toggleDuaBookmark = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ duaId: z.string().uuid(), bookmarked: z.boolean() }).parse(data),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    if (data.bookmarked) {
      const { error } = await supabase
        .from("dua_bookmarks")
        .upsert(
          { user_id: userId, dua_id: data.duaId },
          { onConflict: "user_id,dua_id", ignoreDuplicates: true },
        );
      if (error && !String(error.message).includes("duplicate")) throw new Error(error.message);
    } else {
      const { error } = await supabase
        .from("dua_bookmarks")
        .delete()
        .eq("user_id", userId)
        .eq("dua_id", data.duaId);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

export const updateDeenSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        dhikr_count: z.number().int().min(0).optional(),
        dhikr_target: z.number().int().min(1).max(10_000).optional(),
        reminders_enabled: z.boolean().optional(),
        prayer_reminder_time: z.string().regex(TIME_RE).optional(),
        dhikr_reminder_time: z.string().regex(TIME_RE).optional(),
        dua_reminder_time: z.string().regex(TIME_RE).optional(),
        prayer_reminder_enabled: z.boolean().optional(),
        dhikr_reminder_enabled: z.boolean().optional(),
        dua_reminder_enabled: z.boolean().optional(),
        prayer_closing_alert_minutes: z.number().int().min(0).max(60).optional(),
        haptic_enabled: z.boolean().optional(),
        dua_swipe_sensitivity: z.enum(["low", "medium", "high"]).optional(),
        last_dua_index: z.number().int().min(0).max(10_000).optional(),
        last_dua_category: z.string().max(40).optional(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const { error, data: row } = await supabase
      .from("user_deen_settings")
      .upsert({ user_id: userId, ...data }, { onConflict: "user_id" })
      .select("*")
      .single();
    if (error) {
      logDbError("updateDeenSettings", userId, error, { keys: Object.keys(data) });
      throwFriendlyDataError("user_deen_settings", error);
    }
    return row;
  });
