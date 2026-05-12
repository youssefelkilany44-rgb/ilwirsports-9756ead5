import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * getIdentity — aggregates the signals that power Premium Profile v2.
 * No new tables: derives level/tier from existing activity (sessions, hosting,
 * MVPs, prayer streak, club rankings).
 */
export const getIdentity = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;

    const sinceIso = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();

    const [
      profileRes,
      sessionsAttendedRes,
      sessionsHostedRes,
      mvpRes,
      prayerRes,
      clubsRes,
      rankingRes,
      recentSessionsRes,
    ] = await Promise.all([
      supabase
        .from("profiles")
        .select("id,display_name,username,avatar_url,bio,location,jersey_size")
        .eq("id", userId)
        .maybeSingle(),
      supabase
        .from("session_participants")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .in("status", ["joined", "attended"]),
      supabase
        .from("sessions")
        .select("id", { count: "exact", head: true })
        .eq("host_id", userId),
      supabase
        .from("tournament_matches")
        .select("id", { count: "exact", head: true })
        .eq("mvp_user_id", userId),
      supabase
        .from("prayer_logs")
        .select("prayer_date")
        .eq("user_id", userId)
        .gte("prayer_date", sinceIso.slice(0, 10))
        .order("prayer_date", { ascending: false }),
      supabase
        .from("club_members")
        .select("club_id,role,clubs(name,logo_url,slug)")
        .eq("user_id", userId)
        .limit(6),
      supabase
        .from("club_rankings")
        .select("points,wins,losses,mvp_count")
        .eq("user_id", userId),
      supabase
        .from("session_participants")
        .select("status,sessions(id,title,start_at,sports(name))")
        .eq("user_id", userId)
        .order("joined_at", { ascending: false })
        .limit(5),
    ]);

    // ---- Prayer streak (consecutive days incl. today/yesterday) ----
    const dates = new Set(
      (prayerRes.data ?? []).map((r: any) => r.prayer_date as string),
    );
    let streak = 0;
    const cursor = new Date();
    // grace: if today not yet logged, start from yesterday
    if (!dates.has(cursor.toISOString().slice(0, 10))) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (dates.has(cursor.toISOString().slice(0, 10))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }

    const sessionsCount = sessionsAttendedRes.count ?? 0;
    const hostedCount = sessionsHostedRes.count ?? 0;
    const mvpCount = mvpRes.count ?? 0;
    const totalPoints = (rankingRes.data ?? []).reduce(
      (acc: number, r: any) => acc + (r.points ?? 0),
      0,
    );
    const wins = (rankingRes.data ?? []).reduce(
      (acc: number, r: any) => acc + (r.wins ?? 0),
      0,
    );

    // ---- XP formula (derived, not stored). Phase 2 will persist it. ----
    const xp =
      sessionsCount * 40 +
      hostedCount * 80 +
      mvpCount * 120 +
      streak * 25 +
      totalPoints * 10 +
      wins * 30;

    // Level curve: each level needs 25% more than the last, base 200
    let level = 1;
    let need = 200;
    let acc = 0;
    while (acc + need <= xp) {
      acc += need;
      level += 1;
      need = Math.round(need * 1.25);
    }
    const xpIntoLevel = xp - acc;
    const xpForNext = need;

    // Tier ladder
    const tier =
      level >= 30
        ? { name: "Legend", grad: "from-amber-400 via-yellow-300 to-amber-500" }
        : level >= 20
          ? { name: "Champion", grad: "from-emerald-300 via-teal-200 to-emerald-400" }
          : level >= 12
            ? { name: "Vanguard", grad: "from-emerald-400 to-cyan-300" }
            : level >= 6
              ? { name: "Rising", grad: "from-emerald-500 to-emerald-300" }
              : { name: "Rookie", grad: "from-zinc-400 to-zinc-200" };

    // Consistency: distinct prayer days in last 30 / 30
    const consistency = Math.round((dates.size / 30) * 100);

    // Achievements (derived booleans; gives badges to render)
    const achievements: Array<{ key: string; label: string; tone: "emerald" | "gold"; unlocked: boolean }> = [
      { key: "first-session", label: "First Whistle", tone: "emerald", unlocked: sessionsCount >= 1 },
      { key: "ten-sessions", label: "Iron Boots", tone: "emerald", unlocked: sessionsCount >= 10 },
      { key: "host", label: "Captain", tone: "gold", unlocked: hostedCount >= 1 },
      { key: "host-five", label: "Commander", tone: "gold", unlocked: hostedCount >= 5 },
      { key: "mvp", label: "MVP", tone: "gold", unlocked: mvpCount >= 1 },
      { key: "streak-7", label: "7-Day Salah", tone: "emerald", unlocked: streak >= 7 },
      { key: "streak-30", label: "30-Day Salah", tone: "gold", unlocked: streak >= 30 },
    ];

    return {
      profile: profileRes.data ?? null,
      identity: {
        level,
        xp,
        xpIntoLevel,
        xpForNext,
        tier,
        consistency,
      },
      stats: {
        sessions: sessionsCount,
        hosted: hostedCount,
        mvps: mvpCount,
        wins,
        streak,
        prayerDays30: dates.size,
        clubPoints: totalPoints,
      },
      clubs: clubsRes.data ?? [],
      recent: recentSessionsRes.data ?? [],
      achievements,
    };
  });
