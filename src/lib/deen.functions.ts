import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const PRAYERS = ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const;
type PrayerName = (typeof PRAYERS)[number];

function todayIso(): string {
  // Local date YYYY-MM-DD
  const d = new Date();
  const tz = d.getTimezoneOffset();
  const local = new Date(d.getTime() - tz * 60_000);
  return local.toISOString().slice(0, 10);
}

export const getDeenFeed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const today = todayIso();
    const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);

    const [todayRes, weekRes, duasRes, cardsRes] = await Promise.all([
      supabase
        .from("prayer_logs")
        .select("prayer")
        .eq("user_id", userId)
        .eq("prayer_date", today),
      supabase
        .from("prayer_logs")
        .select("prayer,prayer_date")
        .eq("user_id", userId)
        .gte("prayer_date", since),
      supabase
        .from("duas")
        .select("id,slug,title,arabic,transliteration,meaning,category")
        .order("title", { ascending: true }),
      supabase
        .from("quran_cards")
        .select("id,ayah_ref,arabic,translation,reflection,theme")
        .order("created_at", { ascending: false }),
    ]);

    const todayPrayers = new Set<string>((todayRes.data ?? []).map((r: any) => r.prayer));

    // Group by date for streak + weekly chart.
    const byDate = new Map<string, Set<string>>();
    for (const row of weekRes.data ?? []) {
      const s = byDate.get(row.prayer_date) ?? new Set();
      s.add(row.prayer);
      byDate.set(row.prayer_date, s);
    }

    // Streak: count consecutive days back from today (today optional) with all 5.
    let streak = 0;
    let cursor = new Date(today + "T00:00:00");
    // If today is incomplete, streak still counts from yesterday backward.
    if ((byDate.get(today)?.size ?? 0) === 5) streak += 1;
    cursor.setDate(cursor.getDate() - 1);
    for (let i = 0; i < 30; i++) {
      const key = cursor.toISOString().slice(0, 10);
      if ((byDate.get(key)?.size ?? 0) === 5) {
        streak += 1;
        cursor.setDate(cursor.getDate() - 1);
      } else break;
    }

    // Last 7 days completion counts.
    const weekly: { date: string; count: number }[] = [];
    const d = new Date(today + "T00:00:00");
    for (let i = 6; i >= 0; i--) {
      const c = new Date(d);
      c.setDate(c.getDate() - i);
      const key = c.toISOString().slice(0, 10);
      weekly.push({ date: key, count: byDate.get(key)?.size ?? 0 });
    }

    return {
      today,
      prayers: PRAYERS.map((p) => ({ key: p, done: todayPrayers.has(p) })),
      streak,
      weekly,
      duas: duasRes.data ?? [],
      cards: cardsRes.data ?? [],
    };
  });

export const togglePrayer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ prayer: z.enum(PRAYERS), done: z.boolean() }).parse(data),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const today = todayIso();
    if (data.done) {
      const { error } = await supabase.from("prayer_logs").upsert(
        {
          user_id: userId,
          prayer: data.prayer as PrayerName,
          prayer_date: today,
        },
        { onConflict: "user_id,prayer,prayer_date", ignoreDuplicates: true },
      );
      if (error && !String(error.message).includes("duplicate")) throw new Error(error.message);
    } else {
      const { error } = await supabase
        .from("prayer_logs")
        .delete()
        .eq("user_id", userId)
        .eq("prayer", data.prayer)
        .eq("prayer_date", today);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });
