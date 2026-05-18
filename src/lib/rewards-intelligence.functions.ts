import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type MomentumStatus =
  | "locked_in"
  | "strong_rise"
  | "rebuilding"
  | "comeback_mode"
  | "warming_up";

export type RewardsIntelligence = {
  momentum: {
    status: MomentumStatus;
    label: string;
    sub: string;
    streakDays: number;
    last7Xp: number;
    prev7Xp: number;
    deltaPct: number; // signed
    activeDaysLast14: number;
    lastActiveAt: string | null;
  };
  nextUnlock: {
    code: string | null;
    label: string | null;
    percent: number | null;
    level: number | null;
    xpRemaining: number;
    xpPerActiveDay: number;
    estimatedDays: number | null; // null when no recent activity
    activitySuggestion: string;
  } | null;
  insights: string[]; // rotating discipline tips
  timeline: Array<{
    id: string;
    kind: "unlocked" | "expired" | "expiring_soon";
    code: string;
    percent: number;
    label: string;
    level: number;
    at: string;
    expiresAt: string | null;
  }>;
};

// Curated discipline insights — rotated client-side; deterministic order so
// the same user sees stable copy across renders within the same week.
const INSIGHTS = [
  "Consistency outranks hype. One honest session beats a loud week.",
  "Best sessions happen after discipline, not after motivation.",
  "Show up for the rep nobody is watching. That's the one that counts.",
  "Niyyah first. Effort second. Results follow.",
  "Small streaks compound into legacy. Don't break the chain today.",
  "Rest is part of the protocol — not the opposite of it.",
  "Your weakest session this month is still ahead of last month's best.",
  "Discipline is a form of self-respect. Treat it that way.",
];

function pickInsights(seed: number, n = 3): string[] {
  const out: string[] = [];
  const used = new Set<number>();
  for (let i = 0; out.length < n && i < INSIGHTS.length * 2; i++) {
    const idx = (seed + i * 3) % INSIGHTS.length;
    if (used.has(idx)) continue;
    used.add(idx);
    out.push(INSIGHTS[idx]);
  }
  return out;
}

function levelFromXp(xp: number) {
  let level = 1, need = 200, acc = 0;
  while (acc + need <= xp) { acc += need; level += 1; need = Math.round(need * 1.25); }
  return { level, xpIntoLevel: xp - acc, xpForNext: need };
}

function totalXpForLevel(target: number): number {
  let need = 200, acc = 0;
  for (let i = 1; i < target; i++) { acc += need; need = Math.round(need * 1.25); }
  return acc;
}

const REWARDS = [
  { level: 3,  code: "ILWIR5",  percent: 5,  label: "Rising Discount" },
  { level: 6,  code: "ILWIR10", percent: 10, label: "ILWIR+ Welcome" },
  { level: 12, code: "VANG15",  percent: 15, label: "Vanguard Drop" },
  { level: 20, code: "CHAMP20", percent: 20, label: "Champion Tier" },
  { level: 30, code: "LGND25",  percent: 25, label: "Legend Status" },
] as const;

function dayKey(d: Date): string {
  return `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
}

function classifyMomentum(
  streak: number,
  last7: number,
  prev7: number,
  activeDays14: number,
  hoursSinceActive: number,
): { status: MomentumStatus; label: string; sub: string; deltaPct: number } {
  const deltaPct =
    prev7 === 0
      ? last7 > 0
        ? 100
        : 0
      : Math.round(((last7 - prev7) / Math.max(1, prev7)) * 100);

  if (hoursSinceActive > 96 && last7 < prev7 / 2) {
    return {
      status: "comeback_mode",
      label: "Comeback mode",
      sub: "Your engine is idle — one session resets the rhythm.",
      deltaPct,
    };
  }
  if (streak >= 5 && last7 >= prev7) {
    return {
      status: "locked_in",
      label: "Locked in",
      sub: `${streak}-day streak — momentum compounding cleanly.`,
      deltaPct,
    };
  }
  if (last7 > prev7 * 1.15 && last7 > 0) {
    return {
      status: "strong_rise",
      label: "Strong rise",
      sub: `XP up ${deltaPct}% over last week. Keep the slope.`,
      deltaPct,
    };
  }
  if (activeDays14 >= 3 && last7 < prev7) {
    return {
      status: "rebuilding",
      label: "Rebuilding",
      sub: "Pace cooled — rebuild with one disciplined session.",
      deltaPct,
    };
  }
  return {
    status: "warming_up",
    label: "Warming up",
    sub: "Your reward engine is calibrating to your rhythm.",
    deltaPct,
  };
}

export const getRewardsIntelligence = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const now = new Date();
    const since30 = new Date(now.getTime() - 30 * 24 * 3600_000);

    const [{ data: xpRows }, { data: unlocks }] = await Promise.all([
      supabase
        .from("xp_events")
        .select("amount, created_at")
        .eq("user_id", userId)
        .gte("created_at", since30.toISOString())
        .order("created_at", { ascending: false }),
      supabase
        .from("reward_unlocks")
        .select("reward_code, percent, label, level, unlocked_at, expires_at")
        .eq("user_id", userId)
        .order("unlocked_at", { ascending: false })
        .limit(20),
    ]);

    const events: Array<{ amount: number; created_at: string }> = xpRows ?? [];

    // Total XP — we still need full sum for level math; fetch lifetime quickly.
    const { data: lifetimeRows } = await supabase
      .from("xp_events")
      .select("amount")
      .eq("user_id", userId);
    const lifetimeXp = (lifetimeRows ?? []).reduce(
      (a: number, r: any) => a + (r.amount ?? 0),
      0,
    );
    const { level } = levelFromXp(lifetimeXp);

    // Bucket recent activity
    const last7End = now.getTime();
    const last7Start = last7End - 7 * 24 * 3600_000;
    const prev7Start = last7End - 14 * 24 * 3600_000;

    let last7 = 0;
    let prev7 = 0;
    const dayBuckets = new Set<string>();
    const dayBuckets14 = new Set<string>();
    let lastActiveAt: string | null = null;

    for (const e of events) {
      const t = new Date(e.created_at);
      const ms = t.getTime();
      if (!lastActiveAt) lastActiveAt = e.created_at;
      if (ms >= last7Start) {
        last7 += e.amount ?? 0;
        dayBuckets.add(dayKey(t));
      } else if (ms >= prev7Start) {
        prev7 += e.amount ?? 0;
      }
      if (ms >= prev7Start) dayBuckets14.add(dayKey(t));
    }

    // Streak: consecutive days back from "today" with at least one xp event.
    const eventDayKeys = new Set(events.map((e) => dayKey(new Date(e.created_at))));
    let streak = 0;
    for (let i = 0; i < 60; i++) {
      const d = new Date(now.getTime() - i * 24 * 3600_000);
      if (eventDayKeys.has(dayKey(d))) streak += 1;
      else if (i > 0) break;
    }

    const hoursSinceActive = lastActiveAt
      ? Math.max(0, (now.getTime() - new Date(lastActiveAt).getTime()) / 3600_000)
      : Number.POSITIVE_INFINITY;

    const momentumCls = classifyMomentum(
      streak,
      last7,
      prev7,
      dayBuckets14.size,
      hoursSinceActive,
    );

    // Next unlock projection
    const nextReward = REWARDS.find((r) => level < r.level) ?? null;
    let nextUnlock: RewardsIntelligence["nextUnlock"] = null;
    if (nextReward) {
      const xpRemaining = Math.max(0, totalXpForLevel(nextReward.level) - lifetimeXp);
      const xpPerActiveDay =
        dayBuckets.size > 0 ? Math.round(last7 / Math.max(1, dayBuckets.size)) : 0;
      const estimatedDays =
        xpPerActiveDay > 0 ? Math.max(1, Math.ceil(xpRemaining / xpPerActiveDay)) : null;
      const suggestion =
        xpPerActiveDay <= 0
          ? "Log one session to seed your forecast."
          : xpPerActiveDay < 30
            ? "Add one extra session this week to halve the wait."
            : "Hold this cadence — the unlock is on track.";
      nextUnlock = {
        code: nextReward.code,
        label: nextReward.label,
        percent: nextReward.percent,
        level: nextReward.level,
        xpRemaining,
        xpPerActiveDay,
        estimatedDays,
        activitySuggestion: suggestion,
      };
    }

    // Timeline: blend unlocks + expiring-soon flags
    const timeline = (unlocks ?? []).map((u: any) => {
      const exp = u.expires_at ? new Date(u.expires_at).getTime() : null;
      const expired = exp != null && exp < now.getTime();
      const expiringSoon =
        exp != null && !expired && exp - now.getTime() < 7 * 24 * 3600_000;
      return {
        id: `${u.reward_code}-${u.unlocked_at}`,
        kind: expired
          ? ("expired" as const)
          : expiringSoon
            ? ("expiring_soon" as const)
            : ("unlocked" as const),
        code: u.reward_code,
        percent: u.percent,
        label: u.label,
        level: u.level,
        at: u.unlocked_at,
        expiresAt: u.expires_at ?? null,
      };
    });

    // Seed insight rotation by ISO week so it changes weekly but is stable
    // across reloads within the same week.
    const weekSeed = Math.floor(now.getTime() / (7 * 24 * 3600_000));

    const result: RewardsIntelligence = {
      momentum: {
        status: momentumCls.status,
        label: momentumCls.label,
        sub: momentumCls.sub,
        streakDays: streak,
        last7Xp: last7,
        prev7Xp: prev7,
        deltaPct: momentumCls.deltaPct,
        activeDaysLast14: dayBuckets14.size,
        lastActiveAt,
      },
      nextUnlock,
      insights: pickInsights(weekSeed, 3),
      timeline,
    };
    return result;
  });
