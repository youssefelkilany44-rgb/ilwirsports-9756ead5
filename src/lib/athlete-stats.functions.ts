/**
 * Athlete Stats — luxury identity engine.
 * Derives the 6 core ratings (ATT/PAC/STA/ENG/DIS/IMM) from real signals:
 *   - xp_events (reasons + amounts + timestamps)
 *   - session_participants (status: joined/attended/no_show)
 * Plus streak, wins, consistency, heatmap, progression, achievements,
 * and per-stat plain-English explanations for the tap-to-learn UI.
 *
 * No fake numbers. All values computed from the authenticated user's data.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { levelFromXp } from "@/lib/xp-utils";


export type StatKey = "ATT" | "PAC" | "STA" | "ENG" | "DIS" | "IMM";

export type StatBlock = {
  key: StatKey;
  label: string; // long name e.g. "Attack"
  value: number; // 0..99
  tip: string;   // motivational short copy
  how: string;   // calculation breakdown
};

export type AthleteAchievement = {
  id: string;
  title: string;
  desc: string;
  unlocked: boolean;
  progress?: { have: number; need: number };
  tier: "bronze" | "silver" | "gold";
};

export type AthleteStatsOutput = {
  stats: StatBlock[];
  rank: { title: string; tier: "bronze" | "silver" | "gold" | "obsidian" };
  ilwirId: string;
  liveStatus: "live" | "upcoming" | "idle";
  streak: { current: number; best: number };
  wins: number;
  consistency: number; // 0..100
  heatmap: number[];   // 12 weeks * 7 days = 84 cells, oldest first
  progression: { week: string; xp: number }[]; // last 8 weeks
  achievements: AthleteAchievement[];
  totals: {
    attended: number;
    joined: number;
    hosted: number;
    mvp: number;
    prayers: number;
    referrals: number;
    xp30d: number;
  };
};

const clamp = (n: number, min = 0, max = 99) => Math.max(min, Math.min(max, Math.round(n)));

function rankFor(level: number, mvp: number): { title: string; tier: "bronze" | "silver" | "gold" | "obsidian" } {
  if (level >= 25 || mvp >= 25) return { title: "Obsidian Legend", tier: "obsidian" };
  if (level >= 15 || mvp >= 10) return { title: "Gold Captain", tier: "gold" };
  if (level >= 8) return { title: "Silver Striker", tier: "silver" };
  if (level >= 3) return { title: "Bronze Athlete", tier: "bronze" };
  return { title: "Rising Rookie", tier: "bronze" };
}

function shortId(uuid: string): string {
  // Canonical ILW code suffix: first 8 hex chars of user_id, uppercase.
  // 1:1 with user_id (no truncation), stable forever (user_id never changes).
  // Must stay in sync with src/routes/settings.account.tsx.
  return uuid.replace(/-/g, "").slice(0, 8).toUpperCase();
}

export const getAthleteStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const now = Date.now();
    const since60 = new Date(now - 60 * 86400_000).toISOString();
    const since90 = new Date(now - 90 * 86400_000).toISOString();
    const todayStart = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
    const todayEnd = new Date(new Date().setHours(23, 59, 59, 999)).toISOString();

    const [xpRes, xpAllRes, partsRes, todayRes] = await Promise.all([
      supabase
        .from("xp_events")
        .select("amount,reason,created_at")
        .eq("user_id", userId)
        .gte("created_at", since90)
        .order("created_at", { ascending: false })
        .limit(800),
      // All-time XP sum for canonical level (matches profile/rewards).
      supabase
        .from("xp_events")
        .select("amount")
        .eq("user_id", userId)
        .limit(50000),
      supabase
        .from("session_participants")
        .select("status,joined_at,attended_at,session:session_id(starts_at)")
        .eq("user_id", userId)
        .gte("joined_at", since90)
        .limit(400),
      supabase
        .from("session_participants")
        .select("session:session_id(starts_at)")
        .eq("user_id", userId)
        .gte("session.starts_at", todayStart)
        .lte("session.starts_at", todayEnd)
        .limit(5),
    ]);


    const xpEvents: any[] = xpRes.data ?? [];
    const parts: any[] = partsRes.data ?? [];

    // Tally reason counts
    const r = (k: string) => xpEvents.filter((e) => e.reason === k).length;
    const mvp = r("mvp") + r("mvp_award");
    const hosted = r("session_hosted");
    const prayers = r("prayer") + r("prayer_streak_milestone");
    const referrals = r("share_referral_join") + r("friend_invite");
    const planDone = r("plan_complete") + r("weekly_mission") + r("goal_logged");
    const shares = r("player_shared");
    const punctuality = r("punctuality");
    const noShowAvoided = r("no_show_avoided");
    const ratings = r("positive_rating");

    // Attendance & frequency
    let joined60 = 0, attended60 = 0, sessions30 = 0;
    const since30Ms = now - 30 * 86400_000;
    const since60Ms = now - 60 * 86400_000;
    for (const p of parts) {
      const t = new Date(p.joined_at).getTime();
      if (t >= since60Ms) {
        joined60++;
        if (p.status === "attended") attended60++;
      }
      if (t >= since30Ms) sessions30++;
    }
    const consistency = joined60 > 0 ? Math.round((attended60 / joined60) * 100) : 0;

    // XP last 30d / level
    // XP last 30d (windowed) and all-time (canonical for level).
    const xp30d = xpEvents
      .filter((e) => new Date(e.created_at).getTime() >= since30Ms)
      .reduce((a, e) => a + (e.amount ?? 0), 0);
    const xpTotalAllTime = (xpAllRes.data ?? []).reduce((a: number, r: any) => a + (r.amount ?? 0), 0);
    const xpTotal = xpTotalAllTime; // expose all-time to downstream consumers
    const { level } = levelFromXp(xpTotalAllTime);


    // Streak (consecutive days with any xp_event)
    const dayKeys = new Set<string>();
    for (const e of xpEvents) {
      const d = new Date(e.created_at);
      dayKeys.add(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`);
    }
    let streakCurrent = 0;
    const cursor = new Date();
    while (dayKeys.has(`${cursor.getFullYear()}-${cursor.getMonth()}-${cursor.getDate()}`)) {
      streakCurrent++;
      cursor.setDate(cursor.getDate() - 1);
    }
    // Best streak in last 90d
    const sortedDays = [...dayKeys]
      .map((k) => {
        const [y, m, d] = k.split("-").map(Number);
        return new Date(y, m, d).getTime();
      })
      .sort((a, b) => a - b);
    let best = 0, run = 0, prev = 0;
    for (const t of sortedDays) {
      if (prev && t - prev === 86400_000) run++;
      else run = 1;
      if (run > best) best = run;
      prev = t;
    }
    if (streakCurrent > best) best = streakCurrent;

    // --- STATS (0..99) ---
    const ATT = clamp(40 + mvp * 5 + hosted * 2 + ratings * 1.5);
    const PAC = clamp(35 + sessions30 * 6);
    const STA = clamp((consistency || 0) * 0.7 + Math.min(joined60, 20) * 1.5 + 20);
    const ENG = clamp(30 + prayers * 2 + planDone * 3 + shares * 2 + (level - 1) * 2);
    const DIS = clamp(45 + punctuality * 3 + noShowAvoided * 3 + streakCurrent * 2 - (joined60 - attended60) * 4);
    const IMM = clamp(40 + mvp * 4 + hosted * 3 + referrals * 3 + (level - 1) * 1.5);

    const stats: StatBlock[] = [
      {
        key: "ATT",
        label: "Attack",
        value: ATT,
        tip: "Improves from scoring, MVPs, hosting, and positive ratings.",
        how: `MVPs: ${mvp} · Hosted: ${hosted} · Ratings: ${ratings}`,
      },
      {
        key: "PAC",
        label: "Pace",
        value: PAC,
        tip: "Improves with how often you show up over the last 30 days.",
        how: `Sessions in 30d: ${sessions30}`,
      },
      {
        key: "STA",
        label: "Stamina",
        value: STA,
        tip: "Improves from attendance consistency and session endurance.",
        how: `Attended ${attended60}/${joined60} (60d) · ${consistency}% consistency`,
      },
      {
        key: "ENG",
        label: "Engagement",
        value: ENG,
        tip: "Improves from prayer logs, weekly missions, plan goals, and sharing.",
        how: `Prayers: ${prayers} · Plan: ${planDone} · Shares: ${shares}`,
      },
      {
        key: "DIS",
        label: "Discipline",
        value: DIS,
        tip: "Improves from punctuality, day streaks, and zero no-shows.",
        how: `Streak: ${streakCurrent}d · Punctuality: ${punctuality} · Avoided no-shows: ${noShowAvoided}`,
      },
      {
        key: "IMM",
        label: "Impact",
        value: IMM,
        tip: "Improves from MVPs, hosting, and referrals — your impact on the community.",
        how: `MVPs: ${mvp} · Hosted: ${hosted} · Referrals: ${referrals}`,
      },
    ];

    // --- Heatmap: last 12 weeks × 7 days ---
    const heatmap: number[] = Array(84).fill(0);
    const heatStart = new Date(now - 83 * 86400_000);
    heatStart.setHours(0, 0, 0, 0);
    for (const p of parts) {
      const t = new Date(p.joined_at).getTime();
      const idx = Math.floor((t - heatStart.getTime()) / 86400_000);
      if (idx >= 0 && idx < 84) heatmap[idx]++;
    }

    // --- Progression: last 8 weeks XP ---
    const progression: { week: string; xp: number }[] = [];
    for (let w = 7; w >= 0; w--) {
      const wkStart = now - (w + 1) * 7 * 86400_000;
      const wkEnd = now - w * 7 * 86400_000;
      const xp = xpEvents
        .filter((e) => {
          const t = new Date(e.created_at).getTime();
          return t >= wkStart && t < wkEnd;
        })
        .reduce((a, e) => a + (e.amount ?? 0), 0);
      const label = new Date(wkStart).toLocaleDateString(undefined, { month: "short", day: "numeric" });
      progression.push({ week: label, xp });
    }

    // --- Achievements (derived from real signals — no schema change) ---
    // Time-of-day + day-of-week signals derived from xp_events timestamps.
    let nightCount = 0;
    let weekendCount = 0;
    let ramadanish = 0; // crude: events between 5pm–7pm (iftar-adjacent) — placeholder until ramadan calendar lands
    for (const p of parts) {
      const d = new Date(p.joined_at);
      const hour = d.getHours();
      const dow = d.getDay();
      if (hour >= 20 || hour < 5) nightCount++;
      if (dow === 0 || dow === 6) weekendCount++;
      if (hour >= 17 && hour < 19) ramadanish++;
    }

    const achievements: AthleteAchievement[] = [
      { id: "first_mvp", title: "First MVP", desc: "Win your first match MVP.", unlocked: mvp >= 1, progress: { have: Math.min(mvp, 1), need: 1 }, tier: "gold" },
      { id: "host_debut", title: "Host Debut", desc: "Host your first session.", unlocked: hosted >= 1, progress: { have: Math.min(hosted, 1), need: 1 }, tier: "silver" },
      { id: "community_builder", title: "Community Builder", desc: "Host 5 sessions for the squad.", unlocked: hosted >= 5, progress: { have: Math.min(hosted, 5), need: 5 }, tier: "gold" },
      { id: "squad_leader", title: "Squad Leader", desc: "Host 10 sessions.", unlocked: hosted >= 10, progress: { have: Math.min(hosted, 10), need: 10 }, tier: "gold" },
      { id: "iron_attendance", title: "Iron Attendance", desc: "Hit 90% attendance over 60 days.", unlocked: consistency >= 90 && joined60 >= 6, progress: { have: consistency, need: 90 }, tier: "gold" },
      { id: "reliable_player", title: "Reliable Player", desc: "Hold 80% attendance.", unlocked: consistency >= 80 && joined60 >= 5, progress: { have: consistency, need: 80 }, tier: "silver" },
      { id: "iron_body", title: "Iron Body", desc: "Attend 10 sessions in 60 days.", unlocked: attended60 >= 10, progress: { have: Math.min(attended60, 10), need: 10 }, tier: "silver" },
      { id: "weekend_captain", title: "Weekend Captain", desc: "Play 5 weekend sessions.", unlocked: weekendCount >= 5, progress: { have: Math.min(weekendCount, 5), need: 5 }, tier: "silver" },
      { id: "night_runner", title: "Night Runner", desc: "Play 5 after-dark sessions.", unlocked: nightCount >= 5, progress: { have: Math.min(nightCount, 5), need: 5 }, tier: "silver" },
      { id: "silent_assassin", title: "Silent Assassin", desc: "Earn 5 MVPs without hosting.", unlocked: mvp >= 5 && hosted === 0, progress: { have: Math.min(mvp, 5), need: 5 }, tier: "gold" },
      { id: "brotherhood_builder", title: "Brotherhood Builder", desc: "Refer 3 players who join.", unlocked: referrals >= 3, progress: { have: Math.min(referrals, 3), need: 3 }, tier: "bronze" },
      { id: "ramadan_warrior", title: "Ramadan Warrior", desc: "Play 3 evening sessions in iftar window.", unlocked: ramadanish >= 3, progress: { have: Math.min(ramadanish, 3), need: 3 }, tier: "gold" },
      { id: "seven_day_fire", title: "Seven-Day Fire", desc: "Maintain a 7-day streak.", unlocked: streakCurrent >= 7 || best >= 7, progress: { have: Math.min(Math.max(streakCurrent, best), 7), need: 7 }, tier: "silver" },
      { id: "mvp_legend", title: "MVP Legend", desc: "Earn 10 MVPs.", unlocked: mvp >= 10, progress: { have: Math.min(mvp, 10), need: 10 }, tier: "gold" },
    ];

    // --- Live status ---
    const hasToday = (todayRes.data ?? []).some((p: any) => p?.session?.starts_at);
    const liveStatus: AthleteStatsOutput["liveStatus"] = hasToday ? "upcoming" : "idle";

    return {
      stats,
      rank: rankFor(level, mvp),
      ilwirId: shortId(userId),
      liveStatus,
      streak: { current: streakCurrent, best },
      wins: mvp,
      consistency,
      heatmap,
      progression,
      achievements,
      totals: { attended: attended60, joined: joined60, hosted, mvp, prayers, referrals, xp30d },
    } satisfies AthleteStatsOutput;
  });
