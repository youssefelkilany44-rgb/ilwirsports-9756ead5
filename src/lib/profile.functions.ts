import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
// NOTE: supabaseAdmin is imported lazily inside handlers to avoid pulling
// `@/integrations/supabase/client.server` into the client bundle via the
// server-fn split transform (top-level imports in *.functions.ts ship to
// the client; only handler bodies are stripped).
import { z } from "zod";
import { levelFromXp } from "@/lib/xp-utils";
import { REWARDS_CATALOG } from "@/lib/rewards-catalog";
import { grantEligibleRewards } from "@/lib/reward-unlocks";
import { localDateInTz } from "@/lib/time-zone";
import { currentDayStreak } from "@/lib/day-streak";
import { logXpAwardFailure } from "@/lib/xp-logger.server";
import { withServerFnLogging } from "@/lib/serverfn-logger";
import { excludeNonXpReasons } from "@/lib/scoring/xp-reasons";

function tierFromLevel(level: number) {
  if (level >= 30) return { name: "Legend", grad: "from-amber-400 via-yellow-300 to-amber-500" };
  if (level >= 20)
    return { name: "Champion", grad: "from-emerald-300 via-teal-200 to-emerald-400" };
  if (level >= 12) return { name: "Vanguard", grad: "from-emerald-400 to-cyan-300" };
  if (level >= 6) return { name: "Rising", grad: "from-emerald-500 to-emerald-300" };
  return { name: "Rookie", grad: "from-zinc-400 to-zinc-200" };
}

// ISO Monday-start week (UTC)
function weekStartIso(d = new Date()) {
  const day = (d.getUTCDay() + 6) % 7; // 0=Mon
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day));
  return start.toISOString().slice(0, 10);
}

export async function fetchIdentityCore(supabase: any, userId: string) {
  const sinceIso = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();

  const [
    profileRes,
    profilePrivateRes,
    sessionsAttendedRes,
    sessionsHostedRes,
    mvpRes,
    prayerRes,
    clubsRes,
    rankingRes,
    xpSumRes,
    xpFeedRes,
    duaRes,
    honoursRes,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id,display_name,username,avatar_url,bio")
      .eq("id", userId)
      .maybeSingle(),
    supabase
      .from("profiles_private")
      .select(
        "location,jersey_size,reminder_time,reminder_timezone,reminders_enabled,reminder_frequency,reminder_personality,inactivity_pause_days,last_activity_at,expiry_alert_days,reward_expiry_alerts_enabled,expiry_alert_channel,prayer_reminders_enabled,checkin_reminders_enabled,terms_accepted_at,privacy_accepted_at",
      )
      .eq("id", userId)
      .maybeSingle(),
    supabase
      .from("session_participants")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .in("status", ["joined", "attended"]),
    supabase.from("sessions").select("id", { count: "exact", head: true }).eq("host_id", userId),
    // ── ONE canonical MVP source (matches getUserMvpHistory). ─────────────
    // session_mvp_awards (category='mvp') is the mature store with XP &
    // audit. The headline count MUST equal history list length. Per-game
    // MVPs (session_game_log) are a different granularity and excluded.
    supabase
      .from("session_mvp_awards")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("category", "mvp"),
    supabase
      .from("prayer_logs")
      .select("prayer_date")
      .eq("user_id", userId)
      .gte("prayer_date", sinceIso.slice(0, 10)),
    supabase
      .from("club_members")
      .select("club_id,role,clubs(name,logo_url,slug)")
      .eq("user_id", userId)
      .limit(6),
    supabase.from("club_rankings").select("points,wins,losses,mvp_count").eq("user_id", userId),
    excludeNonXpReasons(supabase.from("xp_events").select("amount").eq("user_id", userId)).limit(
      50000,
    ),
    supabase
      .from("xp_events")
      .select("id,amount,reason,ref_type,ref_id,metadata,created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("dua_bookmarks")
      .select("created_at,duas(title,category)")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(3),
    supabase
      .from("xp_events")
      .select("amount")
      .eq("user_id", userId)
      .eq("reason", "flex_honours")
      .limit(50000),
  ]);

  // Consecutive days with ≥1 logged prayer, anchored to Kuala Lumpur so the
  // streak matches how the Deen tab writes prayer_date (KL calendar day), not
  // the server's UTC day — otherwise the "today" check drifted near midnight.
  const dates = new Set((prayerRes.data ?? []).map((r: any) => r.prayer_date));
  const streak = currentDayStreak(localDateInTz(new Date(), "Asia/Kuala_Lumpur"), (key) =>
    dates.has(key),
  );

  const xp = (xpSumRes.data ?? []).reduce((a: number, r: any) => a + (r.amount ?? 0), 0);
  const honours = (honoursRes.data ?? []).reduce((a: number, r: any) => a + (r.amount ?? 0), 0);
  const { level, xpIntoLevel, xpForNext } = levelFromXp(xp);
  const tier = tierFromLevel(level);

  const sessionsCount = sessionsAttendedRes.count ?? 0;
  const hostedCount = sessionsHostedRes.count ?? 0;
  const mvpCount = mvpRes.count ?? 0;
  const totalPoints = (rankingRes.data ?? []).reduce((a: number, r: any) => a + (r.points ?? 0), 0);
  const wins = (rankingRes.data ?? []).reduce((a: number, r: any) => a + (r.wins ?? 0), 0);

  // Validated hosted sessions: only sessions this user hosted (not cancelled)
  // where at least one NON-HOST participant genuinely attended. This is the
  // fair, spam-proof host-count used across the app.
  let hostedValidatedCount = 0;
  {
    const { data: hostedRows } = await supabase
      .from("sessions")
      .select("id, status")
      .eq("host_id", userId)
      .neq("status", "cancelled")
      .limit(2000);
    const hostedIds = (hostedRows ?? []).map((r: any) => r.id);
    if (hostedIds.length > 0) {
      const { data: attendedRows } = await supabase
        .from("session_participants")
        .select("session_id, user_id")
        .in("session_id", hostedIds)
        .eq("status", "attended")
        .neq("user_id", userId);
      const validSet = new Set<string>();
      for (const r of (attendedRows ?? []) as any[]) {
        if (r?.session_id) validSet.add(r.session_id);
      }
      hostedValidatedCount = validSet.size;
    }
  }

  return {
    profile: profileRes.data ? { ...profileRes.data, ...(profilePrivateRes.data ?? {}) } : null,
    identity: {
      level,
      xp,
      honours,
      xpIntoLevel,
      xpForNext,
      tier,
      prayerActivity30: Math.round((dates.size / 30) * 100),
    },
    stats: {
      sessions: sessionsCount,
      hosted: hostedCount,
      hostedValidated: hostedValidatedCount,
      mvps: mvpCount,
      wins,
      streak,
      prayerDays30: dates.size,
      clubPoints: totalPoints,
      honours,
    },
    clubs: clubsRes.data ?? [],
    achievements: [
      {
        key: "first-session",
        label: "First Whistle",
        tone: "emerald" as const,
        unlocked: sessionsCount >= 1,
      },
      {
        key: "ten-sessions",
        label: "Iron Boots",
        tone: "emerald" as const,
        unlocked: sessionsCount >= 10,
      },
      { key: "host", label: "Captain", tone: "gold" as const, unlocked: hostedCount >= 1 },
      { key: "host-five", label: "Commander", tone: "gold" as const, unlocked: hostedCount >= 5 },
      { key: "mvp", label: "MVP", tone: "gold" as const, unlocked: mvpCount >= 1 },
      { key: "streak-7", label: "7-Day Salah", tone: "emerald" as const, unlocked: streak >= 7 },
      { key: "streak-30", label: "30-Day Salah", tone: "gold" as const, unlocked: streak >= 30 },
    ],
    xpFeed: xpFeedRes.data ?? [],
    deenRecent: (duaRes.data ?? []).map((d: any) => ({
      title: d.duas?.title ?? "Dua",
      category: d.duas?.category ?? null,
      at: d.created_at,
    })),
    whyDeen: buildWhyDeen(
      streak,
      (duaRes.data ?? []).map((d: any) => d.duas?.title).filter(Boolean),
    ),
  };
}

function buildWhyDeen(streak: number, recentTitles: string[]) {
  const streakBit =
    streak >= 14
      ? `Your ${streak}-day prayer streak is strong — the plan pushes depth (longer dhikr, Quran reflection).`
      : streak >= 5
        ? `Your ${streak}-day streak is solid — the plan protects it and adds one new habit.`
        : streak >= 1
          ? `You're rebuilding (${streak}-day streak) — the plan focuses on the 5 daily prayers first.`
          : `Your streak is at zero — the plan offers a gentle restart, no guilt.`;
  const duaBit = recentTitles.length
    ? ` Because you recently engaged "${recentTitles[0]}", we reinforce that theme.`
    : ` No duas bookmarked yet, so we suggest a foundational athlete dhikr.`;
  return streakBit + duaBit;
}

async function syncRewardUnlocks(userId: string, level: number) {
  // Use the service client: reward_unlocks INSERT is server-only for security.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await grantEligibleRewards(supabaseAdmin, userId, level, async (notification) => {
    const { error } = await supabaseAdmin.rpc("create_notification", {
      _user_id: userId,
      _type: "reward_unlocked",
      _title: notification.title,
      _body: notification.body,
      _link: notification.link,
    });
    if (error) throw new Error(`Unable to notify reward unlock: ${error.message}`);
  });
}

export const getIdentity = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    return fetchIdentityCore(supabase, userId);
  });

export const getRewards = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data: xpRows } = await excludeNonXpReasons(
      supabase.from("xp_events").select("amount").eq("user_id", userId),
    ).limit(50000);
    const xp = (xpRows ?? []).reduce((a: number, r: any) => a + (r.amount ?? 0), 0);
    const { level, xpIntoLevel, xpForNext } = levelFromXp(xp);

    // Persist newly-unlocked tiers, then fetch full history.
    await syncRewardUnlocks(userId, level);
    const { data: history } = await supabase
      .from("reward_unlocks")
      .select("reward_code,level,percent,label,unlocked_at,expires_at")
      .eq("user_id", userId)
      .order("unlocked_at", { ascending: false });

    const now = Date.now();
    const rewards = REWARDS_CATALOG.map((r) => {
      const h = (history ?? []).find((x: any) => x.reward_code === r.code);
      const expiresAt = h?.expires_at ?? null;
      const expired = expiresAt ? new Date(expiresAt).getTime() < now : false;
      return {
        ...r,
        unlocked: level >= r.level,
        levelsAway: Math.max(0, r.level - level),
        unlockedAt: h?.unlocked_at ?? null,
        expiresAt,
        expired,
      };
    });
    const next = rewards.find((r) => !r.unlocked) ?? null;
    return {
      xp,
      level,
      xpIntoLevel,
      xpForNext,
      tier: tierFromLevel(level),
      rewards,
      next,
      history: history ?? [],
    };
  });

// ---------- Weekly Mission Engine ----------
// XP awarded per single mission (clamped server-side so the AI can't inflate).
const MISSION_XP_MIN = 15;
const MISSION_XP_MAX = 25;
const MILESTONE_XP = 150;
// R157: Allow 5 plans/month (1 per ISO week) so 5-Monday calendar months (e.g. Nov 2026) never dead-end users.
const MAX_PLANS_PER_MONTH = 5;
const PILLARS = ["Iman", "Leadership", "Workrate", "Ikhlas", "Respect"] as const;

function monthStartIso(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}
function nextWeekStartIso(d = new Date()) {
  const day = (d.getUTCDay() + 6) % 7;
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 7));
  return start.toISOString();
}
function clampXp(n: any): number {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return MISSION_XP_MIN;
  return Math.max(MISSION_XP_MIN, Math.min(MISSION_XP_MAX, v));
}

// Normalize whatever the model returns into a stable 6-mission shape.
function normalizePlan(raw: any) {
  const headline = String(raw?.headline ?? "Your week of intention").slice(0, 80);
  const summary = String(raw?.summary ?? "").slice(0, 240);
  const why = String(raw?.why ?? raw?.why_text ?? "").slice(0, 320);
  const sportIn = Array.isArray(raw?.sport) ? raw.sport.slice(0, 3) : [];
  const deenIn = Array.isArray(raw?.deen) ? raw.deen.slice(0, 3) : [];

  const sport = sportIn.map((it: any, i: number) => ({
    title: String(it?.title ?? `Sport mission ${i + 1}`).slice(0, 120),
    detail: String(it?.detail ?? "").slice(0, 240),
    xp: clampXp(it?.xp ?? 20),
    pillar: PILLARS.includes(it?.pillar)
      ? it.pillar
      : (["Workrate", "Leadership", "Respect"][i] ?? "Workrate"),
  }));
  const deen = deenIn.map((it: any, i: number) => ({
    title: String(it?.title ?? `Deen mission ${i + 1}`).slice(0, 120),
    detail: String(it?.detail ?? "").slice(0, 240),
    xp: clampXp(it?.xp ?? 20),
    pillar: PILLARS.includes(it?.pillar) ? it.pillar : (["Iman", "Ikhlas", "Iman"][i] ?? "Iman"),
  }));
  return { headline, summary, why, sport, deen };
}

// Build a deterministic fallback when AI is unavailable / over budget.
function fallbackPlan() {
  return normalizePlan({
    headline: "Quiet discipline week",
    summary: "Six small, focused missions. Show up, log it, move on.",
    why: "Default plan — AI was unavailable when this week opened.",
    sport: [
      {
        title: "100 focused touches after Maghrib.",
        detail: "Quality over volume. Track them honestly.",
        xp: 20,
        pillar: "Workrate",
      },
      {
        title: "One full warm-up, no shortcuts.",
        detail: "Mobility, activation, breath.",
        xp: 15,
        pillar: "Respect",
      },
      {
        title: "Train precision over power today.",
        detail: "Slow it down. Clean reps.",
        xp: 25,
        pillar: "Leadership",
      },
    ],
    deen: [
      {
        title: "2-minute silent gratitude after training.",
        detail: "Hands lowered. Just dhikr.",
        xp: 15,
        pillar: "Ikhlas",
      },
      {
        title: "Read one ayah before sleep.",
        detail: "One ayah, with translation.",
        xp: 20,
        pillar: "Iman",
      },
      {
        title: "Pray Fajr on time once this week.",
        detail: "Just once. Build the muscle.",
        xp: 25,
        pillar: "Iman",
      },
    ],
  });
}

async function generatePlanJson(core: Awaited<ReturnType<typeof fetchIdentityCore>>) {
  const apiKey = process.env.LOVABLE_API_KEY;
  if (!apiKey) return { plan: fallbackPlan(), source: "fallback" as const };

  const recentDeen = core.deenRecent.length
    ? core.deenRecent
        .map((d: any) => `- ${d.title}${d.category ? ` (${d.category})` : ""}`)
        .join("\n")
    : "- (none logged yet)";

  const streakNote =
    core.stats.streak >= 14
      ? "Strong streak — push depth (Quran reflection, longer dhikr blocks)."
      : core.stats.streak >= 5
        ? "Solid streak — protect it. Add one new dhikr habit."
        : core.stats.streak >= 1
          ? "Streak just started — focus on rebuilding all 5 daily prayers."
          : "Streak broken — gentle restart, one prayer at a time, no guilt.";

  const prompt = `You are ILWIR's weekly mission engine for a Muslim athlete. Tone: brotherly, brief, premium, calm, never shaming. No emojis. Output strict JSON.

User snapshot:
- Tier: ${core.identity.tier.name} (Lv ${core.identity.level}, ${core.identity.xp} XP)
- Sessions joined: ${core.stats.sessions}, hosted: ${core.stats.hosted}, MVPs: ${core.stats.mvps}
- Prayer streak: ${core.stats.streak} days (${core.stats.prayerDays30}/30 this month)
- Prayer activity (30d): ${core.identity.prayerActivity30}%
- Coaching cue: ${streakNote}
- Recent deen behavior:
${recentDeen}

Generate ONE week of 6 missions: exactly 3 sport + 3 deen. Each grants 15-25 XP. Tag each with one of the ILWIR pillars: Iman, Leadership, Workrate, Ikhlas, Respect.

Also output "why": one short sentence explaining why THIS plan was generated for this user (reference their streak, recent deen, or consistency). Premium calm voice. Max 28 words.

Strict JSON schema:
{
  "headline": string (max 8 words),
  "summary": string (max 28 words, second person),
  "why": string (max 28 words),
  "sport": [ { "title": string, "detail": string, "xp": 15-25, "pillar": one of Iman/Leadership/Workrate/Ikhlas/Respect } x3 ],
  "deen":  [ { "title": string, "detail": string, "xp": 15-25, "pillar": one of Iman/Leadership/Workrate/Ikhlas/Respect } x3 ]
}`;

  try {
    const r = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        // Cost guard: short JSON profile enrichment. Every AI call in the app shipped
        // unbounded, so a runaway generation billed for tokens
        // nobody reads.
        max_tokens: 600,
        messages: [
          { role: "system", content: "You return ONLY valid JSON, no prose, no code fences." },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!r.ok) return { plan: fallbackPlan(), source: "fallback" as const };
    const j = await r.json();
    const content = j?.choices?.[0]?.message?.content ?? "";
    const cleaned = content.replace(/^```json\s*|\s*```$/g, "").trim();
    const parsed = JSON.parse(cleaned);
    return { plan: normalizePlan(parsed), source: "ai" as const };
  } catch (e) {
    console.error("AI plan failed", e);
    return { plan: fallbackPlan(), source: "fallback" as const };
  }
}

// Returns the persisted weekly plan for the current week, generating + saving
// it on first call. Enforces max 4 plans / calendar month. Idempotent.
//
// Soft-auth: a missing/expired bearer must NOT throw a 401 Response — that
// surfaces as "Error: [object Response]" + blank screen. Instead return a
// structured signed-out payload so the UI renders an empty plan preview.
export const getAiIdentityPlan = createServerFn({ method: "POST" }).handler(async () => {
  const ws = weekStartIso();
  const correlationId =
    globalThis.crypto?.randomUUID?.() ??
    `cid-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const signedOut = {
    plan: null,
    why: null,
    source: "signed-out" as const,
    weekStart: ws,
    nextRefreshAt: nextWeekStartIso(),
    error: "Sign in to see your weekly plan.",
    errorCode: "AUTH_REQUIRED" as const,
    fallback: true as const,
    correlationId,
  };

  // Soft inline auth — never throw a 401 Response.
  const { getRequest } = await import("@tanstack/react-start/server");
  const { createClient } = await import("@supabase/supabase-js");
  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return signedOut;
  const req = getRequest();
  const authHeader = req?.headers?.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) return signedOut;
  const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
  const { data: userRes } = await supabase.auth.getUser();
  const userId = userRes?.user?.id;
  if (!userId) return signedOut;

  let step: "cache-read" | "cap-check" | "fetch-core" | "ai-generate" | "persist" | "reread" =
    "cache-read";
  return withServerFnLogging("getAiIdentityPlan", { userId }, async () => {
    try {
      // 1. Try cached weekly plan first (idempotent — no AI call, no XP, no cap hit)
      const { data: existing } = await supabase
        .from("weekly_plans")
        .select("plan,why_text,generation_source,created_at")
        .eq("user_id", userId)
        .eq("week_start", ws)
        .maybeSingle();

      if (existing?.plan) {
        return {
          plan: existing.plan,
          why: existing.why_text ?? null,
          source: existing.generation_source ?? "auto",
          weekStart: ws,
          nextRefreshAt: nextWeekStartIso(),
          error: null,
        };
      }

      // 2. Monthly cap check
      step = "cap-check";
      const monthStart = monthStartIso();
      const { count: monthCount } = await supabase
        .from("weekly_plans")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .gte("created_at", monthStart);

      if ((monthCount ?? 0) >= MAX_PLANS_PER_MONTH) {
        return {
          plan: null,
          why: null,
          source: "capped",
          weekStart: ws,
          nextRefreshAt: nextWeekStartIso(),
          error: "Monthly plan limit reached. Your next plan unlocks next month.",
        };
      }

      // 3. Generate + persist (best-effort — race-safe via unique constraint)
      step = "fetch-core";
      const core = await fetchIdentityCore(supabase, userId);
      step = "ai-generate";
      const { plan, source } = await generatePlanJson(core);
      step = "persist";
      const { error: insErr } = await supabase.from("weekly_plans").insert({
        user_id: userId,
        week_start: ws,
        plan,
        generation_source: source,
        why_text: plan.why || null,
      });
      if (insErr && !/duplicate key/i.test(insErr.message)) {
        console.error(
          "[getAiIdentityPlan] persist soft-fail",
          JSON.stringify({ correlationId, step, userId, weekStart: ws, error: insErr.message }),
        );
      }
      // Re-read so we always return the row that "won" the race
      step = "reread";
      const { data: row } = await supabase
        .from("weekly_plans")
        .select("plan,why_text,generation_source")
        .eq("user_id", userId)
        .eq("week_start", ws)
        .maybeSingle();

      return {
        plan: row?.plan ?? plan,
        why: row?.why_text ?? plan.why ?? null,
        source: row?.generation_source ?? source,
        weekStart: ws,
        nextRefreshAt: nextWeekStartIso(),
        error: null,
      };
    } catch (e) {
      // Never let an unhandled throw bubble as a 500 → blank screen.
      const err = e as Error;
      console.error(
        "[getAiIdentityPlan] failed",
        JSON.stringify({
          correlationId,
          step,
          userId,
          weekStart: ws,
          message: err?.message ?? String(e),
          name: err?.name ?? null,
          at: new Date().toISOString(),
        }),
      );
      return {
        plan: null,
        why: null,
        source: "error" as const,
        weekStart: ws,
        nextRefreshAt: nextWeekStartIso(),
        error: "Weekly plan temporarily unavailable. Please try again shortly.",
        correlationId,
        failedStep: step,
      };
    }
  });
});

// Resolve a mission's XP from the user's stored weekly plan — never from the client.
async function resolveStoredMissionXp(
  supabase: any,
  userId: string,
  ws: string,
  category: string,
  title: string,
): Promise<number | null> {
  const { data } = await supabase
    .from("weekly_plans")
    .select("plan")
    .eq("user_id", userId)
    .eq("week_start", ws)
    .maybeSingle();
  const list = (data?.plan as any)?.[category];
  if (!Array.isArray(list)) return null;
  const hit = list.find((m: any) => String(m?.title ?? "") === title);
  return hit ? clampXp(hit.xp) : null;
}

// Locked-once mission completion. Awards XP exactly once via the existing
// award_xp RPC (which has ON CONFLICT DO NOTHING via xp_events idempotency).
// When all 6 missions done, awards the weekly milestone XP exactly once.
export const completeMission = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      category: z.enum(["sport", "deen"]),
      title: z.string().min(1).max(200),
      xp: z.number().int().min(MISSION_XP_MIN).max(MISSION_XP_MAX),
    }),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const ws = weekStartIso();
    const missionXp = await resolveStoredMissionXp(supabase, userId, ws, data.category, data.title);
    if (missionXp == null) {
      return {
        ok: false,
        alreadyDone: false,
        xpAwarded: 0,
        milestoneUnlocked: false,
        error: "Mission not found in this week's plan.",
      };
    }

    // Completions are server-written only (no client INSERT policy). Cap at
    // six missions per week so an edited plan cannot mint unbounded XP.
    const { supabaseAdmin: completionWriter } = await import("@/integrations/supabase/client.server");
    const { count: weekCount } = await completionWriter
      .from("plan_item_completions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("week_start", ws);
    if ((weekCount ?? 0) >= 6) {
      return {
        ok: false,
        alreadyDone: false,
        xpAwarded: 0,
        milestoneUnlocked: false,
        error: "Weekly mission limit reached.",
      };
    }

    // Insert completion; if it already exists, do NOT re-award XP.
    const { data: inserted, error: insErr } = await completionWriter
      .from("plan_item_completions")
      .insert({ user_id: userId, week_start: ws, category: data.category, title: data.title })
      .select("id")
      .maybeSingle();

    const alreadyDone =
      !inserted && (insErr?.code === "23505" || /duplicate key/i.test(insErr?.message ?? ""));
    if (insErr && !alreadyDone) {
      return {
        ok: false,
        alreadyDone: false,
        xpAwarded: 0,
        milestoneUnlocked: false,
        error: insErr.message,
      };
    }

    let xpAwarded = 0;
    let milestoneUnlocked = false;

    if (!alreadyDone) {
      // Award the mission XP via admin (so RLS-free, idempotent via xp_events).
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error: xpErr } = await supabaseAdmin.rpc("award_xp", {
        _user_id: userId,
        _amount: missionXp,
        _reason: "weekly_mission",
        _ref_type: "weekly_mission",
        _ref_id: undefined,
        _meta: { week_start: ws, category: data.category, title: data.title },
      });
      if (xpErr) {
        await logXpAwardFailure(xpErr, {
          userId,
          amount: missionXp,
          reason: "weekly_mission",
          refType: "weekly_mission",
          metadata: { week_start: ws, category: data.category, title: data.title },
          source: "completeMission",
        });
        // Don't silently claim success — the completion row exists but XP write failed.
        return {
          ok: false,
          alreadyDone: false,
          xpAwarded: 0,
          milestoneUnlocked: false,
          error: `XP award failed: ${xpErr.message}`,
        };
      }
      xpAwarded = missionXp;

      // Check milestone: 6 distinct completions this week
      const { count } = await supabase
        .from("plan_item_completions")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("week_start", ws)
        .in("category", ["sport", "deen"]);

      if ((count ?? 0) >= 6) {
        const { data: mile, error: mileErr } = await supabase
          .from("weekly_milestone_unlocks")
          .insert({ user_id: userId, week_start: ws, xp_awarded: MILESTONE_XP })
          .select("id")
          .maybeSingle();
        if (mile && !mileErr) {
          const { error: mileXpErr } = await supabaseAdmin.rpc("award_xp", {
            _user_id: userId,
            _amount: MILESTONE_XP,
            _reason: "weekly_milestone",
            _ref_type: "weekly_milestone",
            _ref_id: undefined,
            _meta: { week_start: ws },
          });
          if (mileXpErr) {
            await logXpAwardFailure(mileXpErr, {
              userId,
              amount: MILESTONE_XP,
              reason: "weekly_milestone",
              refType: "weekly_milestone",
              metadata: { week_start: ws },
              source: "completeMission",
            });
            // Mission XP did land; milestone XP failed. Surface partial state.
            return {
              ok: false,
              alreadyDone: false,
              xpAwarded,
              milestoneUnlocked: false,
              error: `Milestone XP award failed: ${mileXpErr.message}`,
            };
          }
          milestoneUnlocked = true;
          xpAwarded += MILESTONE_XP;
        }
      }
    }

    return { ok: true, alreadyDone, xpAwarded, milestoneUnlocked, error: null };
  });

// Read all mission completions for the current week (used by the UI to lock cards).
//
// Soft-auth: a transient/expired session must NOT throw a 401 Response — that
// surfaces in the UI as "Error: [object Response]" + blank screen. Instead,
// when no bearer token is present we return an empty week so the cards stay
// unlocked and the page renders.
export const getPlanCompletions = createServerFn({ method: "GET" }).handler(async () => {
  const ws = weekStartIso();
  const empty = { weekStart: ws, items: [] as any[], milestone: null as any };

  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { createClient } = await import("@supabase/supabase-js");

    const SUPABASE_URL = process.env.SUPABASE_URL;
    const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return empty;

    const req = getRequest();
    const authHeader = req?.headers?.get("authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (!token) return empty;

    const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    });

    const { data: userRes } = await supabase.auth.getUser();
    const userId = userRes?.user?.id;
    if (!userId) return empty;

    return await withServerFnLogging("getPlanCompletions", { userId }, async () => {
      const [{ data: items }, { data: milestone }] = await Promise.all([
        supabase
          .from("plan_item_completions")
          .select("category,title,completed_at")
          .eq("user_id", userId)
          .eq("week_start", ws),
        supabase
          .from("weekly_milestone_unlocks")
          .select("unlocked_at,xp_awarded")
          .eq("user_id", userId)
          .eq("week_start", ws)
          .maybeSingle(),
      ]);
      return { weekStart: ws, items: items ?? [], milestone: milestone ?? null };
    });
  } catch (err) {
    // Never throw a Response/Error from this read — it blanks the profile page.
    // Soft-fail to an empty week so cards render unlocked.

    console.error("[getPlanCompletions] soft-fail:", err);
    return empty;
  }
});

// ----- Deprecated: kept for backward compatibility with the old UI -----
// Unticking is no longer allowed. `done: false` is a no-op.
export const togglePlanItem = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      category: z.enum(["sport", "deen", "challenge"]),
      title: z.string().min(1).max(200),
      done: z.boolean(),
      xp: z.number().int().min(MISSION_XP_MIN).max(MISSION_XP_MAX).optional(),
    }),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    if (!data.done) {
      // Anti-exploit: completed missions are permanently locked.
      return { ok: false, error: "Missions cannot be unticked once completed." };
    }
    if (data.category === "challenge") {
      // Legacy free-text challenges are retired: completions award XP via a
      // DB trigger, so a caller-chosen title must never be recorded here.
      return { ok: false, error: "Challenges can no longer be completed here." };
    }
    // Delegate to the new locked, XP-aware path. XP comes from the stored plan only.
    const { supabase, userId } = context as any;
    const ws = weekStartIso();
    const xp = await resolveStoredMissionXp(supabase, userId, ws, data.category, data.title);
    if (xp == null) return { ok: false, error: "Mission not found in this week's plan." };
    const { data: inserted, error: insErr } = await supabase
      .from("plan_item_completions")
      .insert({ user_id: userId, week_start: ws, category: data.category, title: data.title })
      .select("id")
      .maybeSingle();
    const dupe =
      !inserted && (insErr?.code === "23505" || /duplicate key/i.test(insErr?.message ?? ""));
    if (insErr && !dupe) return { ok: false, error: insErr.message };
    if (!dupe) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error: xpErr } = await supabaseAdmin.rpc("award_xp", {
        _user_id: userId,
        _amount: xp,
        _reason: "weekly_mission",
        _ref_type: "weekly_mission",
        _ref_id: undefined,
        _meta: { week_start: ws, category: data.category, title: data.title },
      });
      if (xpErr) {
        await logXpAwardFailure(xpErr, {
          userId,
          amount: xp,
          reason: "weekly_mission",
          refType: "weekly_mission",
          metadata: { week_start: ws, category: data.category, title: data.title },
          source: "togglePlanItem",
        });
        return { ok: false, error: `XP award failed: ${xpErr.message}` };
      }
    }
    return { ok: true, error: null };
  });

// ============== Reminder settings ==============

export const updateReminderSettings = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      reminder_time: z.string().regex(/^\d{2}:\d{2}$/, "HH:MM"),
      reminder_timezone: z.string().min(1).max(64),
      reminders_enabled: z.boolean(),
      reminder_frequency: z.enum(["daily", "once"]).default("daily"),
      reminder_personality: z
        .enum(["gentle", "focused", "competitive", "spiritual"])
        .default("gentle"),
      inactivity_pause_days: z.number().int().min(1).max(90).default(14),
      expiry_alert_days: z.number().int().min(1).max(60).default(7),
      reward_expiry_alerts_enabled: z.boolean().default(true),
      expiry_alert_channel: z.enum(["in_app", "email", "push"]).default("in_app"),
      prayer_reminders_enabled: z.boolean().default(true),
      checkin_reminders_enabled: z.boolean().default(true),
    }),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { error } = await supabase.from("profiles_private").upsert(
      {
        id: userId,
        reminder_time: data.reminder_time,
        reminder_timezone: data.reminder_timezone,
        reminders_enabled: data.reminders_enabled,
        reminder_frequency: data.reminder_frequency,
        reminder_personality: data.reminder_personality,
        inactivity_pause_days: data.inactivity_pause_days,
        expiry_alert_days: data.expiry_alert_days,
        reward_expiry_alerts_enabled: data.reward_expiry_alerts_enabled,
        expiry_alert_channel: data.expiry_alert_channel,
        prayer_reminders_enabled: data.prayer_reminders_enabled,
        checkin_reminders_enabled: data.checkin_reminders_enabled,
      },
      { onConflict: "id" },
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true, error: null };
  });

// Last N reminder cron evaluations for the current user (audit log view).
export const fetchReminderEvents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data, error } = await supabase
      .from("reminder_events")
      .select("id,evaluated_at,status,reason,personality,title,body,next_scheduled_at")
      .eq("user_id", userId)
      .order("evaluated_at", { ascending: false })
      .limit(15);
    if (error) return { events: [], error: error.message };
    return { events: data ?? [], error: null as string | null };
  });

// Create in-app alerts for unlocked rewards within `expiry_alert_days` of expiring.
export const checkRewardExpiryAlerts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data: prof } = await supabase
      .from("profiles_private")
      .select("expiry_alert_days,reward_expiry_alerts_enabled,expiry_alert_channel")
      .eq("id", userId)
      .maybeSingle();
    // Respect the independent toggle.
    if (prof?.reward_expiry_alerts_enabled === false) return { created: 0, skipped: "disabled" };
    // Only the in-app channel is wired up today; email/push are placeholders.
    if (prof?.expiry_alert_channel && prof.expiry_alert_channel !== "in_app") {
      return { created: 0, skipped: `channel:${prof.expiry_alert_channel}` };
    }
    const days = Math.max(1, Math.min(60, prof?.expiry_alert_days ?? 7));
    const horizon = new Date(Date.now() + days * 86400_000).toISOString();
    const nowIso = new Date().toISOString();

    const { data: rows } = await supabase
      .from("reward_unlocks")
      .select("reward_code,percent,label,expires_at")
      .eq("user_id", userId)
      .not("expires_at", "is", null)
      .lt("expires_at", horizon)
      .gt("expires_at", nowIso);

    if (!rows || rows.length === 0) return { created: 0 };

    // Dedupe: skip if a notification with the same link was already created today.
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const { data: existing } = await supabase
      .from("notifications")
      .select("link")
      .eq("user_id", userId)
      .eq("type", "reward_expiry")
      .gte("created_at", todayStart.toISOString());
    const sentLinks = new Set((existing ?? []).map((n: any) => n.link));

    let created = 0;
    for (const r of rows) {
      const link = `/rewards#reward-${r.reward_code}`;
      if (sentLinks.has(link)) continue;
      const dleft = Math.max(
        0,
        Math.ceil((new Date(r.expires_at).getTime() - Date.now()) / 86400_000),
      );
      const { createBellNotification } = await import("@/lib/bell-notification.server");
      const ok = await createBellNotification({
        userId,
        type: "reward_expiry",
        title: `Reward expiring in ${dleft}d`,
        body: `${r.percent}% off · ${r.label} (${r.reward_code}) — use it before it disappears.`,
        link,
        logTag: "rewardExpiry",
      });
      if (ok) created += 1;
    }
    return { created };
  });

// ============== Paginated XP feed ==============

export const getXpFeedPage = createServerFn({ method: "GET" })
  .inputValidator(
    z.object({
      cursor: z.string().nullish(),
      limit: z.number().int().min(1).max(100).default(30),
      reasons: z.array(z.string()).nullish(),
      sort: z.enum(["newest", "oldest"]).default("newest"),
    }),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const ascending = data.sort === "oldest";
    let q = supabase
      .from("xp_events")
      .select("id,amount,reason,ref_type,ref_id,metadata,created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending })
      .limit(data.limit + 1);

    if (data.reasons && data.reasons.length > 0) q = q.in("reason", data.reasons);
    if (data.cursor) {
      q = ascending ? q.gt("created_at", data.cursor) : q.lt("created_at", data.cursor);
    }
    const { data: rows, error } = await q;
    if (error) return { items: [], nextCursor: null, error: error.message };
    const items = (rows ?? []).slice(0, data.limit);
    const hasMore = (rows ?? []).length > data.limit;
    const nextCursor = hasMore ? items[items.length - 1].created_at : null;
    return { items, nextCursor, error: null };
  });
