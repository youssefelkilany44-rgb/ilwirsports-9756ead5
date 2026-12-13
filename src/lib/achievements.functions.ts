/**
 * Achievements catalog + per-user detection.
 *
 * Real engine = public.achievements (catalog) + public.user_achievements
 * (per-user PK user_id, code). This file is the ONLY writer into
 * user_achievements: idempotent on the PK so re-running never grants twice.
 *
 * READ-ONLY: award_xp, REWARDS, reward_unlocks, levelFromXp. We only insert
 * into user_achievements and emit a notification.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hourInTz } from "@/lib/time-zone";

type Progress = { current: number; target: number };

/**
 * Shared detector — also called by the daily maintenance hook so badges
 * unlock + notify within a day even when the user never opens /rewards.
 * Pass a service-role client (supabaseAdmin) when invoked server-side.
 * Idempotent via the user_achievements PK (re-runs grant nothing twice).
 */
export async function detectAndUnlockAchievementsFor(
  supabase: any,
  userId: string,
): Promise<{ newlyUnlocked: string[]; titles: string[] }> {
  const [allRes, mineRes, metrics] = await Promise.all([
    supabase.from("achievements").select("code, title").order("category", { ascending: true }),
    supabase.from("user_achievements").select("code").eq("user_id", userId),
    computeMetrics(supabase, userId),
  ]);

  const already = new Set<string>((mineRes.data ?? []).map((r: any) => r.code));
  const rules = evaluateRules(metrics);
  const toInsert = rules
    .filter((rr) => rr.unlocked && !already.has(rr.code))
    .map((rr) => ({ user_id: userId, code: rr.code }));

  const newlyUnlocked: string[] = [];
  if (toInsert.length > 0) {
    const { data: inserted } = await supabase
      .from("user_achievements")
      .upsert(toInsert, { onConflict: "user_id,code", ignoreDuplicates: true })
      .select("code");
    for (const row of (inserted ?? []) as any[]) newlyUnlocked.push(row.code);
  }

  const titleByCode = new Map<string, string>(
    (allRes.data ?? []).map((a: any) => [a.code, a.title]),
  );
  const titles = newlyUnlocked.map((c) => titleByCode.get(c) ?? c);

  if (newlyUnlocked.length > 0) {
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      await notifyUsers({
        userIds: [userId],
        category: "achievements",
        title:
          newlyUnlocked.length === 1
            ? `Badge unlocked 🏅`
            : `${newlyUnlocked.length} badges unlocked 🏅`,
        body: titles.slice(0, 3).join(" · "),
        url: "/rewards/achievements",
        source: "achievements.detection",
        dedupeKey: `ach:${userId}:${newlyUnlocked.sort().join(",")}`,
      });
    } catch (e) {
      console.warn("[achievements] notify failed", (e as Error).message);
    }
  }

  return { newlyUnlocked, titles };
}

async function computeMetrics(supabase: any, userId: string) {
  const [
    partsRes,
    xpRes,
    mvpRes,
    streakRes,
    clubMemRes,
    clubOwnRes,
    referralRes,
    rainShineRes,
    prayerDaysRes,
    duaBookmarksRes,
    weeklyPlansRes,
  ] = await Promise.all([
    supabase
      .from("session_participants")
      .select("status, session:session_id(start_at, host_id, venue_type)")
      .eq("user_id", userId)
      .limit(2000),
    supabase
      .from("xp_events")
      .select("reason")
      .eq("user_id", userId)
      .in("reason", ["session_hosted", "player_shared"])
      .limit(5000),
    supabase
      .from("session_mvp_awards")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      // ONE canonical MVP source. session_mvp_awards also holds host
      // recognition awards (leadership/workrate/respect/most_improved/
      // brotherhood); counting those here inflated comp_mvp_1 / comp_star_player
      // above the profile headline + MVP history (both filter category='mvp').
      // Match the canonical filter so the achievement never unlocks on non-MVP
      // awards. (G3.2/G3.3 — profile headline count MUST equal history length.)
      .eq("category", "mvp"),
    supabase
      .from("user_streaks")
      .select("longest_days, current_days")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("club_members")
      .select("club_id", { count: "exact", head: true })
      .eq("user_id", userId),
    supabase.from("clubs").select("id", { count: "exact", head: true }).eq("owner_id", userId),
    (async () => {
      // A badge that says "brought 100 players" has to mean players who turned up.
      // This counts exactly what the referral reward pays on: a join whose player was
      // marked attended at the session they were referred to, and did not host it
      // themselves. The thresholds (1, 10, 50, 100) are unchanged.
      //
      // Service role on purpose. The caller's own client cannot read another player's
      // participant row, so an RLS-scoped count would read 0 for every sharer and
      // quietly delete everyone's progress. Both reads are scoped to this user's own
      // joins, so nothing beyond their own referral list is touched.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: joins } = await supabaseAdmin
        .from("share_referral_joins")
        .select("session_id, joined_user_id")
        .eq("sharer_user_id", userId);
      if (!joins || joins.length === 0) return { count: 0 };

      const sessionIds = Array.from(
        new Set((joins as any[]).map((j) => j.session_id).filter(Boolean)),
      ) as string[];
      if (sessionIds.length === 0) return { count: 0 };

      const { data: attended } = await supabaseAdmin
        .from("session_participants")
        .select("session_id, user_id, sessions(host_id)")
        .in("session_id", sessionIds)
        .eq("status", "attended");

      const played = new Set(
        ((attended ?? []) as any[])
          .filter((a) => a?.sessions?.host_id && a.sessions.host_id !== a.user_id)
          .map((a) => `${a.session_id}:${a.user_id}`),
      );
      return {
        count: (joins as any[]).filter((j) => played.has(`${j.session_id}:${j.joined_user_id}`))
          .length,
      };
    })(),
    supabase
      .from("session_participants")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("status", "attended")
      .eq("venue_type_at_attended", "outdoor")
      .in("weather_tone_at_attended", ["medium", "high", "storm"]),
    supabase.from("prayer_logs").select("prayer_date").eq("user_id", userId).limit(2000),
    supabase
      .from("dua_bookmarks")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId),
    supabase
      .from("weekly_plans")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId),
  ]);

  // Sessions attended + deen / night-owl breakdowns
  let attended = 0;
  let lateNight = 0;
  let fajrWindow = 0;
  const hostedSessionAttendees = new Map<string, number>();

  for (const r of (partsRes.data ?? []) as any[]) {
    if (r.status !== "attended") continue;
    attended++;
    const startAt = r?.session?.start_at;
    if (startAt) {
      // Night-owl / dawn windows are LOCAL-time semantics. start_at is UTC, so
      // read the hour in the app's canonical timezone (Asia/Kuala_Lumpur,
      // matching the JAKIM prayer engine) — getUTCHours() put the "dawn" window
      // at ~11am–2pm local, so deen_dawn_breaker never unlocked for real Fajr
      // sessions and night_owl mis-fired. Sessions carry no per-session tz.
      const h = hourInTz(new Date(startAt), "Asia/Kuala_Lumpur");
      if (h >= 21 || h < 2) lateNight++;
      if (h >= 3 && h <= 6) fajrWindow++;
    }
  }

  // Packed house: separately query attended participants for sessions I hosted
  const { data: hostedAttended } = await supabase
    .from("session_participants")
    .select("session_id, session:session_id!inner(host_id)")
    .eq("status", "attended")
    .eq("session.host_id", userId)
    .limit(5000);
  for (const r of (hostedAttended ?? []) as any[]) {
    const sid = r.session_id;
    hostedSessionAttendees.set(sid, (hostedSessionAttendees.get(sid) ?? 0) + 1);
  }
  const maxAttendees = hostedSessionAttendees.size
    ? Math.max(...hostedSessionAttendees.values())
    : 0;

  // XP-driven counts
  let hosted = 0;
  let invited = 0;
  for (const e of (xpRes.data ?? []) as any[]) {
    if (e.reason === "session_hosted") hosted++;
    if (e.reason === "player_shared") invited++;
  }
  const referrals = (referralRes as any)?.count ?? invited;

  // Best (lowest) global all-time XP rank — null if not on the board yet.
  const { data: rankRow } = await supabase
    .from("leaderboard_entries")
    .select("rank")
    .eq("user_id", userId)
    .eq("board_type", "xp")
    .eq("period", "all_time")
    .eq("scope_type", "global")
    .eq("scope_value", "all")
    .maybeSingle();
  const bestXpRank: number | null = (rankRow as any)?.rank ?? null;

  // Spiritual Athlete composite
  const prayerDates = new Set<string>(
    ((prayerDaysRes as any)?.data ?? []).map((r: any) => r.prayer_date),
  );
  const prayerDayCount = prayerDates.size;
  const duaBookmarks = (duaBookmarksRes as any)?.count ?? 0;
  const weeklyPlans = (weeklyPlansRes as any)?.count ?? 0;
  const spiritualAthlete = prayerDayCount >= 7 && duaBookmarks >= 1 && weeklyPlans >= 1 ? 1 : 0;

  return {
    attended,
    lateNight,
    fajrWindow,
    hosted,
    invited,
    referrals,
    packedHouse: maxAttendees,
    mvpCount: (mvpRes as any)?.count ?? 0,
    streakLongest: (streakRes as any)?.data?.longest_days ?? 0,
    clubsJoined: (clubMemRes as any)?.count ?? 0,
    clubsFounded: (clubOwnRes as any)?.count ?? 0,
    bestXpRank,
    rainShine: (rainShineRes as any)?.count ?? 0,
    spiritualAthlete,
  };
}

type RuleResult = { code: string; current: number; target: number; unlocked: boolean };

function evaluateRules(m: Awaited<ReturnType<typeof computeMetrics>>): RuleResult[] {
  const r = (code: string, current: number, target: number): RuleResult => ({
    code,
    current: Math.min(current, target),
    target,
    unlocked: current >= target,
  });
  return [
    // Sessions
    r("sess_first_steps", m.attended, 1),
    r("sess_regular", m.attended, 10),
    r("sess_dedicated", m.attended, 50),
    r("sess_legend", m.attended, 100),
    r("sess_night_owl", m.lateNight, 5),
    // Hosting
    r("host_first", m.hosted, 1),
    r("host_rising", m.hosted, 10),
    r("host_builder", m.hosted, 50),
    r("host_hall_of_fame", m.hosted, 100),
    r("host_packed_house", m.packedHouse, 20),
    // Social
    r("soc_seed", m.referrals, 1),
    r("soc_network", m.referrals, 10),
    r("soc_viral", m.referrals, 50),
    r("soc_leader", m.referrals, 100),
    r("soc_club_founder", m.clubsFounded, 1),
    r("soc_club_member5", m.clubsJoined, 5),
    // Competitive (only MVP / star player are auto-detectable today)
    r("comp_mvp_1", m.mvpCount, 1),
    r("comp_star_player", m.mvpCount, 10),
    // Streak
    r("streak_3", m.streakLongest, 3),
    r("streak_7", m.streakLongest, 7),
    r("streak_14", m.streakLongest, 14),
    r("streak_30", m.streakLongest, 30),
    // Deen
    r("deen_dawn_breaker", m.fajrWindow, 1),
    r("deen_spiritual_athlete", m.spiritualAthlete, 1),
    // Weather / resilience
    r("weather_rain_or_shine", m.rainShine, 1),
    // Leaderboard rank badges (inverted — unlocked when bestXpRank <= N)
    r("rank_top_100", m.bestXpRank !== null && m.bestXpRank <= 100 ? 100 : 0, 100),
    r("rank_top_10", m.bestXpRank !== null && m.bestXpRank <= 10 ? 10 : 0, 10),
    r("rank_top_3", m.bestXpRank !== null && m.bestXpRank <= 3 ? 3 : 0, 3),
    r("rank_top_1", m.bestXpRank === 1 ? 1 : 0, 1),
  ];
}

/**
 * Single entry point: detect → unlock → return full catalog with progress.
 * Idempotent — re-running never grants a code twice (PK conflict ignored).
 */
export const getMyAchievements = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;

    const [allRes, mineRes, balanceRes, ledgerRes, metrics] = await Promise.all([
      supabase
        .from("achievements")
        .select(
          "code, title, description, icon, category, threshold_amount, tier, is_hidden, rarity_pct, rarity_tier, rarity_count",
        )
        .order("category", { ascending: true }),
      supabase.from("user_achievements").select("code, unlocked_at, pinned").eq("user_id", userId),
      supabase.rpc("get_my_reward_points_balance"),
      supabase
        .from("reward_points_ledger")
        .select("id, delta, source, ref_type, created_at, metadata")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(20),
      computeMetrics(supabase, userId),
    ]);

    const mineMap = new Map<string, { unlocked_at: string; pinned: boolean }>(
      (mineRes.data ?? []).map((r: any) => [
        r.code,
        { unlocked_at: r.unlocked_at, pinned: !!r.pinned },
      ]),
    );

    const rules = evaluateRules(metrics);
    const progressByCode = new Map<string, Progress>(
      rules.map((rr) => [rr.code, { current: rr.current, target: rr.target }]),
    );

    // Idempotent insert for newly satisfied rules.
    const toInsert = rules
      .filter((rr) => rr.unlocked && !mineMap.has(rr.code))
      .map((rr) => ({ user_id: userId, code: rr.code }));

    const newlyUnlocked: string[] = [];
    if (toInsert.length > 0) {
      // Users can no longer insert badges directly (RLS): the server writes
      // only rules it evaluated itself for the verified caller.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: inserted, error } = await supabaseAdmin
        .from("user_achievements")
        .upsert(toInsert, { onConflict: "user_id,code", ignoreDuplicates: true })
        .select("code, unlocked_at, pinned");
      if (!error && inserted) {
        for (const row of inserted as any[]) {
          newlyUnlocked.push(row.code);
          mineMap.set(row.code, { unlocked_at: row.unlocked_at, pinned: false });
        }
      }
    }

    // Fire notifications for new unlocks (best-effort; never blocks the response).
    if (newlyUnlocked.length > 0) {
      try {
        const { notifyUsers } = await import("@/lib/notify.server");
        const titles = (allRes.data ?? [])
          .filter((a: any) => newlyUnlocked.includes(a.code))
          .map((a: any) => a.title);
        await notifyUsers({
          userIds: [userId],
          category: "achievements",
          title:
            newlyUnlocked.length === 1
              ? `Badge unlocked 🏅`
              : `${newlyUnlocked.length} badges unlocked 🏅`,
          body: titles.slice(0, 3).join(" · "),
          url: "/rewards/achievements",
          source: "achievements.detection",
          dedupeKey: `ach:${userId}:${newlyUnlocked.sort().join(",")}`,
        });
      } catch (e) {
        console.warn("[achievements] notify failed", (e as Error).message);
      }
    }

    const items = (allRes.data ?? []).map((a: any) => {
      const prog = progressByCode.get(a.code);
      const mine = mineMap.get(a.code);
      return {
        ...a,
        unlocked: !!mine,
        unlocked_at: mine?.unlocked_at ?? null,
        pinned: !!mine?.pinned,
        is_new: newlyUnlocked.includes(a.code),
        progress: prog ?? null,
      };
    });

    return {
      balance: (balanceRes.data as number | null) ?? 0,
      achievements: items,
      ledger: ledgerRes.data ?? [],
      newlyUnlocked,
    };
  });

/** PostgREST's "function not found" codes, for a database that has not applied the RPC yet. */
function isMissingBadgePinRpc(error: { code?: string | null; message?: string | null }): boolean {
  return (
    ["PGRST202", "42883"].includes(error.code ?? "") ||
    /could not find the function|function public\.set_my_badge_pin/i.test(error.message ?? "")
  );
}

function badgePinError(error: { message?: string | null }): Error {
  const msg = error.message ?? "";
  if (msg.includes("pin_limit_exceeded")) {
    return new Error("You can pin up to 3 badges. Unpin one first.");
  }
  return new Error(msg || "Could not update pin");
}

/**
 * Pin or unpin an earned badge to the user's profile.
 * Max 3 pins enforced by DB trigger (raises `pin_limit_exceeded`).
 *
 * Returns ok:false when nothing was updated (the badge is not held by this
 * user). Writes go through set_my_badge_pin (migration 20261019160000):
 * user_achievements has no UPDATE policy, so a direct update matched 0 rows
 * and still reported success.
 */
export const setBadgePin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { code: string; pinned: boolean }) => input)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: changed, error: rpcError } = await supabase.rpc("set_my_badge_pin", {
      _code: data.code,
      _pinned: data.pinned,
    });
    if (!rpcError) return { ok: changed === true };
    if (!isMissingBadgePinRpc(rpcError)) throw badgePinError(rpcError);

    // Fallback until 20261019160000 is applied. Without the RPC this matches 0
    // rows (no UPDATE policy), so the caller gets ok:false, not a silent success.
    const { data: rows, error } = await supabase
      .from("user_achievements")
      .update({ pinned: data.pinned })
      .eq("user_id", userId)
      .eq("code", data.code)
      .select("code");
    if (error) throw badgePinError(error);
    return { ok: (rows ?? []).length > 0 };
  });

/**
 * Per-user Deen-badge visibility on the public profile.
 * Default false (sincerity-first). The user always sees their own Deen badges.
 */
export const setDeenBadgesPublic = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { value: boolean }) => input)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { error } = await supabase
      .from("profiles_private")
      .update({ deen_badges_public: data.value })
      .eq("id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getDeenBadgesPublic = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data } = await supabase
      .from("profiles_private")
      .select("deen_badges_public")
      .eq("id", userId)
      .maybeSingle();
    return { value: !!(data as any)?.deen_badges_public };
  });
