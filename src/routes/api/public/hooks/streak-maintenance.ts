/**
 * Streak Engine — daily maintenance hook.
 *
 * Runs once a day. For every user with at least one qualifying activity
 * event ever, recomputes their streak from EXISTING xp_events (reasons
 * 'session_attended' OR 'session_hosted'). Updates user_streaks, applies
 * the 48h grace + freeze rules, awards milestone XP via the EXISTING
 * award_xp(user, amount, 'streak_bonus', 'streak_milestone_{N}', user_id).
 *
 * READ-ONLY: award_xp body, all triggers, REWARDS, reward_unlocks,
 *   levelFromXp, earning amounts.
 *
 * IDEMPOTENT — milestone awards rely on the existing
 *   `xp_events_dedupe_idx`
 *     UNIQUE (user_id, reason, ref_type, ref_id) WHERE ref_id IS NOT NULL
 * and we always call award_xp with ref_id = user_id and
 * ref_type = `streak_milestone_{N}`. `award_xp` does `INSERT … ON CONFLICT
 * DO NOTHING`, so the second-and-later call for the same milestone is a
 * guaranteed no-op. The hook can run any number of times per day and
 * NEVER double-awards.
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { enqueueNotification } from "@/lib/notify.server";
import { detectAndUnlockAchievementsFor } from "@/lib/achievements.functions";

// review_attendance is excluded until the owner explicitly approves streak credit.
const QUALIFYING_REASONS = ["session_attended", "session_hosted"] as const;
const MILESTONES: { days: number; xp: number }[] = [
  { days: 3, xp: 50 },
  { days: 7, xp: 100 },
  { days: 14, xp: 200 },
  { days: 30, xp: 500 },
  { days: 60, xp: 1000 },
  { days: 100, xp: 2000 },
];
const DEFAULT_FREEZE_ALLOWANCE = 1;

export const Route = createFileRoute("/api/public/hooks/streak-maintenance")({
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

// Today's date string (YYYY-MM-DD) in the given IANA timezone.
function todayInTz(tz: string, now: Date): string {
  try {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return fmt.format(now); // en-CA yields YYYY-MM-DD
  } catch {
    return new Date(now.toISOString().slice(0, 10)).toISOString().slice(0, 10);
  }
}

function dateKeyInTz(iso: string, tz: string): string {
  return todayInTz(tz, new Date(iso));
}

function addDays(yyyyMmDd: string, delta: number): string {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + delta);
  return t.toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  const ta = Date.UTC(ay, am - 1, ad);
  const tb = Date.UTC(by, bm - 1, bd);
  return Math.round((ta - tb) / 86_400_000);
}

// Walk back from anchor, counting consecutive active days.
// Allows ONE skipped day (48h grace).
function computeNaturalStreak(activeDays: Set<string>, anchor: string): number {
  let count = 0;
  let cursor = anchor;
  let graceUsed = false;
  // Guardrail: 400 days max walk.
  for (let i = 0; i < 400; i++) {
    if (activeDays.has(cursor)) {
      count++;
      cursor = addDays(cursor, -1);
    } else if (!graceUsed) {
      graceUsed = true;
      cursor = addDays(cursor, -1);
    } else {
      break;
    }
  }
  return count;
}

async function handler() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const now = new Date();
  const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const since = new Date(now.getTime() - 200 * 86_400_000).toISOString();

  // 1) Pull qualifying activity for the last 200 days for ALL users.
  const { data: events, error } = await supabaseAdmin
    .from("xp_events")
    .select("user_id, created_at, reason")
    .in("reason", QUALIFYING_REASONS)
    .gte("created_at", since)
    .limit(200_000);

  if (error) {
    console.error("[streak-maintenance] events select failed", error);
    return Response.json({ ok: false, error: error.message }, { status: 500 });
  }

  // Group days per user (UTC by default; we'll re-bucket per user with their tz below)
  const userEvents = new Map<string, { iso: string }[]>();
  for (const e of events ?? []) {
    const uid = (e as any).user_id as string;
    if (!userEvents.has(uid)) userEvents.set(uid, []);
    userEvents.get(uid)!.push({ iso: (e as any).created_at });
  }

  if (userEvents.size === 0) {
    return Response.json({ ok: true, users: 0 });
  }

  // 2) Pull timezones + existing streak rows in batch
  const userIds = Array.from(userEvents.keys());
  const [{ data: tzRows }, { data: streakRows }] = await Promise.all([
    supabaseAdmin.from("profiles_private").select("id, reminder_timezone").in("id", userIds),
    supabaseAdmin
      .from("user_streaks")
      .select(
        "user_id, current_days, longest_days, last_active_date, freezes_available, freezes_refilled_month",
      )
      .in("user_id", userIds),
  ]);

  const tzByUser = new Map<string, string>();
  for (const r of tzRows ?? []) {
    tzByUser.set((r as any).id, (r as any).reminder_timezone || "UTC");
  }
  const streakByUser = new Map<string, any>();
  for (const r of streakRows ?? []) {
    streakByUser.set((r as any).user_id, r);
  }

  let updated = 0;
  let milestonesAwarded = 0;
  let freezesUsed = 0;
  let streaksReset = 0;

  for (const userId of userIds) {
    const tz = tzByUser.get(userId) || "UTC";
    const today = todayInTz(tz, now);

    // Build active-day set in this user's tz
    const activeDays = new Set<string>();
    for (const e of userEvents.get(userId)!) {
      activeDays.add(dateKeyInTz(e.iso, tz));
    }
    if (activeDays.size === 0) continue;

    const prev = streakByUser.get(userId) as
      | {
          current_days: number;
          longest_days: number;
          last_active_date: string | null;
          freezes_available: number;
          freezes_refilled_month: string | null;
        }
      | undefined;

    // Monthly freeze refill: 2 freezes/month for active Plus/Pro/Elite members, 1 for free baseline.
    let userAllowance = DEFAULT_FREEZE_ALLOWANCE;
    try {
      const { data: tierRow } = await supabaseAdmin
        .from("memberships")
        .select("tier,status")
        .eq("user_id", userId)
        .eq("status", "active")
        .in("tier", ["plus", "pro", "elite"])
        .maybeSingle();
      if (tierRow) userAllowance = 2;
    } catch {
      /* keep baseline allowance on transient lookup failure */
    }
    let freezesAvailable = prev?.freezes_available ?? userAllowance;
    let refilledMonth = prev?.freezes_refilled_month ?? null;
    if (refilledMonth !== monthKey) {
      freezesAvailable = Math.max(freezesAvailable, userAllowance);
      refilledMonth = monthKey;
    }

    const naturalStreak = computeNaturalStreak(activeDays, today);

    // The most recent active day on or before today
    let lastActive: string | null = null;
    {
      let cursor = today;
      for (let i = 0; i < 30; i++) {
        if (activeDays.has(cursor)) {
          lastActive = cursor;
          break;
        }
        cursor = addDays(cursor, -1);
      }
    }

    const prevCurrent = prev?.current_days ?? 0;
    let newCurrent = naturalStreak;
    let usedFreeze = false;

    // 48h grace + freeze guard: only kick in when natural streak is 0 but
    // the user previously had a streak — meaning > 1 day of inactivity broke it.
    if (naturalStreak === 0 && prevCurrent > 0) {
      const gap = lastActive ? daysBetween(today, lastActive) : 999;
      if (gap >= 2 && freezesAvailable > 0) {
        // Consume a freeze: preserve previous streak.
        freezesAvailable -= 1;
        usedFreeze = true;
        newCurrent = prevCurrent;
        freezesUsed++;
        // Notify (respects prefs/quiet-hours/digest via central RPC)
        enqueueNotification({
          userId,
          category: "achievement",
          type: "streak_freeze_used",
          title: "Streak freeze used",
          body: `Your ${prevCurrent}-day streak is safe 🔥`,
          link: "/profile",
          dedupKey: `streak_freeze:${userId}:${today}`,
          priority: 6,
          metadata: { current_days: prevCurrent, freezes_available: freezesAvailable },
        }).catch(() => {});
      } else {
        streaksReset++;
        newCurrent = 0;
      }
    }

    const longestDays = Math.max(prev?.longest_days ?? 0, newCurrent);

    // Upsert
    const { error: upErr } = await supabaseAdmin.from("user_streaks").upsert(
      {
        user_id: userId,
        current_days: newCurrent,
        longest_days: longestDays,
        last_active_date: lastActive,
        freezes_available: freezesAvailable,
        freezes_refilled_month: refilledMonth,
        last_freeze_used_at: usedFreeze
          ? now.toISOString()
          : prev
            ? ((prev as any).last_freeze_used_at ?? null)
            : null,
        updated_at: now.toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (upErr) {
      console.error("[streak-maintenance] upsert failed", userId, upErr);
      continue;
    }
    updated++;

    // Milestone awards — idempotent via xp_events_dedupe_idx
    for (const m of MILESTONES) {
      if (newCurrent >= m.days) {
        const { error: aErr } = await supabaseAdmin.rpc("award_xp", {
          _user_id: userId,
          _amount: m.xp,
          _reason: "streak_bonus",
          _ref_type: `streak_milestone_${m.days}`,
          _ref_id: userId,
        });
        if (!aErr) milestonesAwarded++;
      }
    }
  }

  // === Daily achievement + rank-badge detection ===========================
  // Idempotent via user_achievements PK — re-runs grant nothing twice. We
  // intentionally run this for every user with recent activity so badges
  // (incl. rank_top_*, streak_*) unlock + notify within a day even when
  // the user never opens /rewards or /profile.
  let achievementsUnlocked = 0;
  let usersWithNewBadges = 0;
  for (const userId of userIds) {
    try {
      const { newlyUnlocked } = await detectAndUnlockAchievementsFor(supabaseAdmin, userId);
      if (newlyUnlocked.length > 0) {
        achievementsUnlocked += newlyUnlocked.length;
        usersWithNewBadges++;
      }
    } catch (e) {
      console.warn("[streak-maintenance] achievement detect failed", userId, (e as Error).message);
    }
  }

  // Refresh achievement rarity cache (slow-moving stat; once a day is plenty).
  try {
    await supabaseAdmin.rpc("refresh_achievement_rarity");
  } catch (e) {
    console.warn("[streak-maintenance] rarity refresh failed", (e as Error).message);
  }

  // === Rank-change push notifications ===================================
  // Compare current rank vs prev_rank on the precomputed leaderboard
  // snapshot. Fires a single dedup'd notification per (user, board, period,
  // scope, computed_at) so re-running the hook never spams.
  let rankNotified = 0;
  try {
    const { data: changes } = await supabaseAdmin
      .from("leaderboard_entries")
      .select("user_id, board_type, period, scope_type, scope_value, rank, prev_rank, computed_at")
      .not("prev_rank", "is", null)
      .lte("rank", 100);
    const BOARD_NAME: Record<string, string> = {
      xp: "XP",
      sessions_hosted: "Sessions Hosted",
      attendance: "Attendance",
      mvp: "MVPs",
      streak: "Streak",
    };
    for (const c of (changes ?? []) as any[]) {
      if (c.rank === c.prev_rank) continue;
      const diff = c.prev_rank - c.rank;
      if (Math.abs(diff) < 1) continue;
      const up = diff > 0;
      const boardLabel = BOARD_NAME[c.board_type] ?? c.board_type;
      const scopeNote = c.scope_type === "global" ? "global" : `${c.scope_type} ${c.scope_value}`;
      const dateKey = String(c.computed_at).slice(0, 10);
      try {
        const res = await enqueueNotification({
          userId: c.user_id,
          category: "achievement",
          type: up ? "rank_up" : "rank_down",
          title: up
            ? `You climbed to #${c.rank} on ${boardLabel}`
            : `You dropped to #${c.rank} on ${boardLabel}`,
          body: up
            ? `Up ${Math.abs(diff)} on the ${scopeNote} board — keep the momentum.`
            : `Down ${Math.abs(diff)} on the ${scopeNote} board — climb back tonight.`,
          link: "/leaderboards",
          dedupKey: `rank_change:${c.user_id}:${c.board_type}:${c.period}:${c.scope_type}:${c.scope_value}:${dateKey}`,
          priority: up ? 5 : 4,
          metadata: {
            board: c.board_type,
            period: c.period,
            scope_type: c.scope_type,
            scope_value: c.scope_value,
            rank: c.rank,
            prev_rank: c.prev_rank,
            delta: diff,
          },
        });
        if ((res as any)?.sent) rankNotified++;
      } catch (e) {
        // never block hook on a single user
      }
    }
  } catch (e) {
    console.warn("[streak-maintenance] rank-change detect failed", (e as Error).message);
  }

  return Response.json({
    ok: true,
    users: userIds.length,
    updated,
    milestonesAwarded,
    freezesUsed,
    streaksReset,
    achievementsUnlocked,
    usersWithNewBadges,
    rankNotified,
  });
}
