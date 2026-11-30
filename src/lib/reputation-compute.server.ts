import { computeOVR, ovrTier, type StatKey } from "@/lib/stat-meta";
import { levelFromXp } from "@/lib/xp-utils";
import { excludeNonXpReasons } from "@/lib/scoring/xp-reasons";

export type CanonicalReputationStat = {
  key: StatKey;
  label: string;
  value: number;
  tip: string;
  how: string;
};

export type CanonicalReputationDebug = {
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

export type CanonicalReputationResult = {
  stats: CanonicalReputationStat[];
  ovr: number;
  tier: ReturnType<typeof ovrTier>;
  debug: CanonicalReputationDebug;
  signals: {
    now: number;
    xpEvents: any[];
    parts: any[];
    level: number;
    mvp: number;
    hosted: number;
    prayers: number;
    referrals: number;
    consistency: number;
    attended60: number;
    joined60: number;
    sessions30: number;
    xp30d: number;
    streakCurrent: number;
    best: number;
    todaySessions: number;
  };
};

const clamp = (n: number, min = 0, max = 99) => Math.max(min, Math.min(max, Math.round(n)));

// ---- Bounded in-memory cache ----------------------------------------------
// Repeated reputation reads across the same request lifecycle (profile tab +
// PlayerCard + quick sheet + leaderboard preview, or a /u/$handle page mixing
// self + public surfaces) collapse onto a single compute. TTL keeps cache
// short enough that fresh xp_events still reflect within seconds.
const REPUTATION_TTL_MS = 15_000;
const REPUTATION_MAX_ENTRIES = 2_000;
const reputationCache = new Map<string, { at: number; v: CanonicalReputationResult }>();

function cacheGet(userId: string): CanonicalReputationResult | null {
  const hit = reputationCache.get(userId);
  if (!hit) return null;
  if (Date.now() - hit.at > REPUTATION_TTL_MS) {
    reputationCache.delete(userId);
    return null;
  }
  // LRU touch
  reputationCache.delete(userId);
  reputationCache.set(userId, hit);
  return hit.v;
}
function cacheSet(userId: string, v: CanonicalReputationResult) {
  if (reputationCache.has(userId)) reputationCache.delete(userId);
  reputationCache.set(userId, { at: Date.now(), v });
  while (reputationCache.size > REPUTATION_MAX_ENTRIES) {
    const k = reputationCache.keys().next().value as string | undefined;
    if (!k) break;
    reputationCache.delete(k);
  }
}
/**
 * Drop a user's canonical reputation cache entry so the next read recomputes
 * from fresh xp_events / session_participants rows. Call from server fns
 * that write XP, mark attendance, change streaks, or otherwise mutate any
 * input to the compute. Cheap no-op if the entry isn't cached.
 */
export function invalidateReputationCache(userId?: string) {
  if (!userId) reputationCache.clear();
  else reputationCache.delete(userId);
}

/** Bulk variant for writers that mutate several users in one transaction. */
export function invalidateReputationCacheMany(userIds: Iterable<string>) {
  for (const id of userIds) reputationCache.delete(id);
}

export async function computeCanonicalReputation(
  supabase: any,
  userId: string,
  opts: { bypassCache?: boolean } = {},
): Promise<CanonicalReputationResult> {
  if (!opts.bypassCache) {
    const cached = cacheGet(userId);
    if (cached) return cached;
  }
  const result = await computeCanonicalReputationUncached(supabase, userId);
  cacheSet(userId, result);
  return result;
}

async function computeCanonicalReputationUncached(
  supabase: any,
  userId: string,
): Promise<CanonicalReputationResult> {
  const now = Date.now();
  const since90 = new Date(now - 90 * 86400_000).toISOString();
  const todayStart = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
  const todayEnd = new Date(new Date().setHours(23, 59, 59, 999)).toISOString();

  const [xpRes, xpAllRes, partsRes, todayRes, streakRes, mvpAwardsRes, attendanceClaimsRes] = await Promise.all([
    supabase
      .from("xp_events")
      .select("amount,reason,created_at")
      .eq("user_id", userId)
      .gte("created_at", since90)
      .order("created_at", { ascending: false })
      .limit(800),
    excludeNonXpReasons(supabase.from("xp_events").select("amount").eq("user_id", userId)).limit(
      50000,
    ),
    supabase
      .from("session_participants")
      .select("session_id,status,joined_at,attended_at,session:session_id(start_at,end_at,status)")
      .eq("user_id", userId)
      .gte("joined_at", since90)
      .limit(400),
    supabase
      .from("session_participants")
      .select("session:session_id(start_at)")
      .eq("user_id", userId)
      .gte("session.start_at", todayStart)
      .lte("session.start_at", todayEnd)
      .limit(5),
    supabase
      .from("user_streaks")
      .select("current_days, longest_days")
      .eq("user_id", userId)
      .maybeSingle(),
    // R160b: Canonical MVP wins come strictly from session_mvp_awards (user_id) — never +5 XP ballot votes.
    supabase
      .from("session_mvp_awards")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId),
    // R160: Include review auto-attendance claims so Profile 60d attendance matches Attended leaderboard.
    supabase
      .from("session_attendance_claims")
      .select("session_id,created_at")
      .eq("user_id", userId)
      .gte("created_at", since90)
      .limit(200),
  ]);

  if (streakRes.error) {
    throw new Error(`Unable to load canonical streak: ${streakRes.error.message}`);
  }

  const xpEvents: any[] = xpRes.data ?? [];
  const parts: any[] = partsRes.data ?? [];
  const r = (k: string) => xpEvents.filter((e) => e.reason === k).length;
  const mvp = Number(mvpAwardsRes.count ?? 0);
  const hosted = r("session_hosted");
  const prayers = r("prayer") + r("prayer_streak_milestone");
  const referrals = r("share_referral_join") + r("friend_invite");
  const planDone = r("plan_complete") + r("weekly_mission") + r("goal_logged");
  const shares = r("player_shared");
  const punctuality = r("punctuality");
  const noShowAvoided = r("no_show_avoided");
  const ratings = r("positive_rating");

  const claimedSessionIds = new Set<string>(
    (attendanceClaimsRes.data ?? []).map((c: any) => String(c.session_id)),
  );
  const seenParticipantSessionIds = new Set<string>();
  let joined60 = 0;
  let attended60 = 0;
  let sessions30 = 0;
  const since30Ms = now - 30 * 86400_000;
  const since60Ms = now - 60 * 86400_000;
  for (const p of parts) {
    const sid = p.session_id ? String(p.session_id) : "";
    if (sid) seenParticipantSessionIds.add(sid);
    const t = new Date(p.joined_at).getTime();
    const attended = p.status === "attended" || Boolean(p.attended_at) || (sid !== "" && claimedSessionIds.has(sid));
    const sessionStatus = String(p.session?.status ?? "").toLowerCase();
    const sessionEndRaw = p.session?.end_at ?? p.session?.start_at ?? null;
    const sessionEndMs = sessionEndRaw ? new Date(sessionEndRaw).getTime() : NaN;
    const sessionEnded = !Number.isFinite(sessionEndMs) || sessionEndMs <= now;
    const excludedStatus =
      p.status === "left" || p.status === "waitlist" || p.status === "kicked";
    const isCancelled = sessionStatus === "cancelled";

    // R156 / R160: Only completed non-cancelled sessions where the player kept their seat
    // count in the 60d attendance denominator & DIS no-show calculation.
    if (t >= since60Ms && !excludedStatus && !isCancelled && (sessionEnded || attended)) {
      joined60++;
      if (attended) attended60++;
    }
    if (t >= since30Ms && !excludedStatus && !isCancelled) sessions30++;
  }
  // R160: Also credit review-claimed sessions not present in recent participant rows
  for (const claim of attendanceClaimsRes.data ?? []) {
    const sid = String(claim.session_id ?? "");
    if (!sid || seenParticipantSessionIds.has(sid)) continue;
    const ct = new Date(claim.created_at).getTime();
    if (ct >= since60Ms) {
      joined60++;
      attended60++;
    }
    if (ct >= since30Ms) sessions30++;
  }
  // This is the 60-day attended/joined ratio; 30-day activity is a separate signal.
  const consistency = joined60 > 0 ? Math.round((attended60 / joined60) * 100) : 0;
  const xp30d = xpEvents
    .filter((e) => new Date(e.created_at).getTime() >= since30Ms)
    .reduce((a, e) => a + (e.amount ?? 0), 0);
  const xpTotalAllTime = (xpAllRes.data ?? []).reduce(
    (a: number, row: any) => a + (row.amount ?? 0),
    0,
  );
  const { level } = levelFromXp(xpTotalAllTime);

  // Streak is written by the streak service. XP-event dates are not a
  // streak source: an XP event can be emitted by several unrelated actions,
  // and deriving a second streak here made the profile disagree with the
  // canonical user_streaks card.
  const streakCurrent = Number(streakRes.data?.current_days ?? 0);
  const best = Number(streakRes.data?.longest_days ?? streakCurrent);

  const values: Record<StatKey, number> = {
    ATT: clamp(40 + mvp * 5 + hosted * 2 + ratings * 1.5),
    PAC: clamp(35 + sessions30 * 6),
    STA: clamp(consistency * 0.7 + Math.min(joined60, 20) * 1.5 + 20),
    ENG: clamp(30 + prayers * 2 + planDone * 3 + shares * 2 + (level - 1) * 2),
    DIS: clamp(
      45 + punctuality * 3 + noShowAvoided * 3 + streakCurrent * 2 - (joined60 - attended60) * 4,
    ),
    IMM: clamp(40 + mvp * 4 + hosted * 3 + referrals * 3 + (level - 1) * 1.5),
  };

  const stats: CanonicalReputationStat[] = [
    {
      key: "ATT",
      label: "Attack",
      value: values.ATT,
      tip: "Improves from scoring, MVPs, hosting, and positive ratings.",
      how: `MVPs: ${mvp} · Hosted: ${hosted} · Ratings: ${ratings}`,
    },
    {
      key: "PAC",
      label: "Pace",
      value: values.PAC,
      tip: "Improves with recent activity over the last 30 days.",
      how: `Sessions in 30d: ${sessions30}`,
    },
    {
      key: "STA",
      label: "Stamina",
      value: values.STA,
      tip: "Improves from the 60-day attendance ratio and session endurance.",
      how: `Attended ${attended60}/${joined60} (60d) · ${consistency}% attendance`,
    },
    {
      key: "ENG",
      label: "Engagement",
      value: values.ENG,
      tip: "Improves from prayer logs, weekly missions, plan goals, and sharing.",
      how: `Prayers: ${prayers} · Plan: ${planDone} · Shares: ${shares}`,
    },
    {
      key: "DIS",
      label: "Discipline",
      value: values.DIS,
      tip: "Improves from punctuality, day streaks, and zero no-shows.",
      how: `Streak: ${streakCurrent}d · Punctuality: ${punctuality} · Avoided no-shows: ${noShowAvoided} · Attended ${attended60}/${joined60}`,
    },
    {
      key: "IMM",
      label: "Impact",
      value: values.IMM,
      tip: "Improves from MVPs, hosting, and referrals — community impact.",
      how: `MVPs: ${mvp} · Hosted: ${hosted} · Referrals: ${referrals}`,
    },
  ];
  const ovr = computeOVR(stats);
  const tier = ovrTier(ovr);
  const weakest = stats.reduce((lo, s) => (s.value < lo.value ? s : lo), stats[0]);
  const disBucket = values.DIS < 55 ? "weak" : values.DIS < 80 ? "ok" : "strong";

  return {
    stats,
    ovr,
    tier,
    debug: {
      attended60,
      joined60,
      attendedRatio: consistency,
      sessions30,
      weakestAxis: { key: weakest.key, value: weakest.value },
      disBucket,
      tierThresholds: [55, 70, 85],
      level,
      xpTotalAllTime,
    },
    signals: {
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
      sessions30,
      xp30d,
      streakCurrent,
      best,
      todaySessions: (todayRes.data ?? []).filter((p: any) => p?.session?.start_at).length,
    },
  };
}
