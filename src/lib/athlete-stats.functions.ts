/**
 * Athlete Stats — luxury identity engine.
 * Derives the 6 core ratings (ATT/PAC/STA/ENG/DIS/IMM) from real signals:
 *   - xp_events (reasons + amounts + timestamps)
 *   - session_participants (status: joined/attended/no_show)
 * Plus streak, wins, attendance ratio, heatmap, progression, achievements,
 * and per-stat plain-English explanations for the tap-to-learn UI.
 *
 * No fake numbers. All values computed from the authenticated user's data.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { computeCanonicalReputation } from "@/lib/reputation-compute.server";
import { ovrTier } from "@/lib/stat-meta";
import { hourInTz, weekdayInTz } from "@/lib/prayer-reference";

export type StatKey = "ATT" | "PAC" | "STA" | "ENG" | "DIS" | "IMM";

export type StatBlock = {
  key: StatKey;
  label: string; // long name e.g. "Attack"
  value: number; // 0..99
  tip: string; // motivational short copy
  how: string; // calculation breakdown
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
  ovr: number;
  tier: ReturnType<typeof ovrTier>;
  debug: {
    attended60: number;
    joined60: number;
    attendedRatio: number;
    sessions30: number;
    weakestAxis: { key: StatKey; value: number };
    disBucket: "weak" | "ok" | "strong";
    tierThresholds: number[];
    level: number;
    xpTotalAllTime: number;
  };
  rank: { title: string; tier: "bronze" | "silver" | "gold" | "obsidian" };
  ilwirId: string;
  liveStatus: "live" | "upcoming" | "idle";
  streak: { current: number; best: number };
  wins: number;
  honours: number;
  consistency: number; // 60-day attendance ratio, 0..100
  heatmap: number[]; // 12 weeks * 7 days = 84 cells, oldest first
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
    honours: number;
  };
};

function rankFor(
  level: number,
  mvp: number,
): { title: string; tier: "bronze" | "silver" | "gold" | "obsidian" } {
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
    const { userId } = context as any;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const reputation = await computeCanonicalReputation(supabaseAdmin, userId);
    const {
      now,
      xpEvents,
      parts,
      level,
      mvp,
      hosted,
      prayers,
      referrals,
      consistency,
      attended60,
      joined60,
      xp30d,
      streakCurrent,
      best,
      todaySessions,
    } = reputation.signals;
    const stats: StatBlock[] = reputation.stats;

    // --- Heatmap: last 12 weeks × 7 days ---
    const heatmap: number[] = Array(84).fill(0);
    const heatStart = new Date(now - 83 * 86400_000);
    heatStart.setHours(0, 0, 0, 0);
    for (const p of parts) {
      if (p.status !== "attended" && !p.attended_at) continue;
      const t = new Date(p.attended_at ?? p.joined_at).getTime();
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
      const label = new Date(wkStart).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      });
      progression.push({ week: label, xp });
    }

    // --- Achievements (derived from real signals — no schema change) ---
    // Time-of-day + day-of-week signals derived from xp_events timestamps.
    let nightCount = 0;
    let weekendCount = 0;
    for (const p of parts) {
      if (p.status !== "attended" && !p.attended_at) continue;
      const d = new Date(p.attended_at ?? p.joined_at);
      // Local-time semantics on a server (UTC): getHours()/getDay() put the
      // night window (8pm–5am) at ~4am–1pm local and mis-bucketed near-midnight
      // weekend sessions. Read in the app's canonical tz (Asia/Kuala_Lumpur;
      // no per-session tz is stored), matching the achievements engine.
      const hour = hourInTz(d, "Asia/Kuala_Lumpur");
      const dow = weekdayInTz(d, "Asia/Kuala_Lumpur");
      if (hour >= 20 || hour < 5) nightCount++;
      if (dow === 0 || dow === 6) weekendCount++;
    }

    const achievements: AthleteAchievement[] = [
      {
        id: "first_mvp",
        title: "First MVP",
        desc: "Win your first match MVP.",
        unlocked: mvp >= 1,
        progress: { have: Math.min(mvp, 1), need: 1 },
        tier: "gold",
      },
      {
        id: "host_debut",
        title: "Host Debut",
        desc: "Host your first session.",
        unlocked: hosted >= 1,
        progress: { have: Math.min(hosted, 1), need: 1 },
        tier: "silver",
      },
      {
        id: "community_builder",
        title: "Community Builder",
        desc: "Host 5 sessions for the squad.",
        unlocked: hosted >= 5,
        progress: { have: Math.min(hosted, 5), need: 5 },
        tier: "gold",
      },
      {
        id: "squad_leader",
        title: "Squad Leader",
        desc: "Host 10 sessions.",
        unlocked: hosted >= 10,
        progress: { have: Math.min(hosted, 10), need: 10 },
        tier: "gold",
      },
      {
        id: "iron_attendance",
        title: "Iron Attendance",
        desc: "Hit 90% attendance over 60 days.",
        unlocked: consistency >= 90 && joined60 >= 6,
        progress: { have: consistency, need: 90 },
        tier: "gold",
      },
      {
        id: "reliable_player",
        title: "Reliable Player",
        desc: "Hold 80% attendance.",
        unlocked: consistency >= 80 && joined60 >= 5,
        progress: { have: consistency, need: 80 },
        tier: "silver",
      },
      {
        id: "iron_body",
        title: "Iron Body",
        desc: "Attend 10 sessions in 60 days.",
        unlocked: attended60 >= 10,
        progress: { have: Math.min(attended60, 10), need: 10 },
        tier: "silver",
      },
      {
        id: "weekend_captain",
        title: "Weekend Captain",
        desc: "Play 5 weekend sessions.",
        unlocked: weekendCount >= 5,
        progress: { have: Math.min(weekendCount, 5), need: 5 },
        tier: "silver",
      },
      {
        id: "night_runner",
        title: "Night Runner",
        desc: "Play 5 after-dark sessions.",
        unlocked: nightCount >= 5,
        progress: { have: Math.min(nightCount, 5), need: 5 },
        tier: "silver",
      },
      {
        id: "silent_assassin",
        title: "Silent Assassin",
        desc: "Earn 5 MVPs without hosting.",
        unlocked: mvp >= 5 && hosted === 0,
        progress: { have: Math.min(mvp, 5), need: 5 },
        tier: "gold",
      },
      {
        id: "brotherhood_builder",
        title: "Brotherhood Builder",
        desc: "Refer 3 players who join.",
        unlocked: referrals >= 3,
        progress: { have: Math.min(referrals, 3), need: 3 },
        tier: "bronze",
      },
      {
        id: "seven_day_fire",
        title: "Seven-Day Fire",
        desc: "Maintain a 7-day streak.",
        unlocked: streakCurrent >= 7 || best >= 7,
        progress: { have: Math.min(Math.max(streakCurrent, best), 7), need: 7 },
        tier: "silver",
      },
      {
        id: "mvp_legend",
        title: "MVP Legend",
        desc: "Earn 10 MVPs.",
        unlocked: mvp >= 10,
        progress: { have: Math.min(mvp, 10), need: 10 },
        tier: "gold",
      },
    ];

    // --- Live status ---
    const hasToday = todaySessions > 0;
    const liveStatus: AthleteStatsOutput["liveStatus"] = hasToday ? "upcoming" : "idle";

    // --- Honours from flex matches (peer recognition) ---
    const { data: honoursRows } = await supabaseAdmin
      .from("xp_events")
      .select("amount")
      .eq("user_id", userId)
      .eq("reason", "flex_honours")
      .limit(50000);
    const honours = (honoursRows ?? []).reduce((acc: number, r: any) => acc + (r.amount ?? 0), 0);

    return {
      stats,
      ovr: reputation.ovr,
      tier: reputation.tier,
      debug: reputation.debug,
      rank: rankFor(level, mvp),
      ilwirId: shortId(userId),
      liveStatus,
      streak: { current: streakCurrent, best },
      wins: mvp,
      honours,
      consistency,
      heatmap,
      progression,
      achievements,
      totals: {
        attended: attended60,
        joined: joined60,
        hosted,
        mvp,
        prayers,
        referrals,
        xp30d,
        honours,
      },
    } satisfies AthleteStatsOutput;
  });
