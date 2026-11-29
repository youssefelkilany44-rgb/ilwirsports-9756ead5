/**
 * AI-driven personalized motivational engine.
 *
 * Pulls a rich slice of the user's ILWIR ecosystem context (XP, level, tier,
 * top sports, attendance/hosting counts, streak signal, unlocked rewards,
 * achievements unlocked, location) and asks Lovable AI to generate ONE
 * cinematic, premium, sport-coded motivational line tailored to the surface
 * the user is currently looking at (profile, store, rewards, sessions, home,
 * clubs, deen, chats, tournaments).
 *
 * The whole ecosystem (XP → tier → store discounts → rewards → sessions)
 * is folded into the prompt so every line connects the dots for the user.
 */
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { levelFromXp } from "@/lib/xp-utils";
import { REWARDS_CATALOG } from "@/lib/rewards-catalog";
import { excludeNonXpReasons } from "@/lib/scoring/xp-reasons";
import { hasAdminAuthority } from "@/lib/require-admin.server";

const SURFACES = [
  "profile",
  "store",
  "rewards",
  "sessions",
  "home",
  "clubs",
  "deen",
  "chats",
  "tournaments",
] as const;
type Surface = (typeof SURFACES)[number];

type MotivationFallbackCode =
  | "AUTH_CONTEXT_MISSING"
  | "AUTH_CLAIMS_INVALID"
  | "SERVER_CONFIG_MISSING"
  | "SERVICE_FAILED";

function tierFromLevel(level: number) {
  if (level >= 30) return "Legend";
  if (level >= 20) return "Champion";
  if (level >= 12) return "Vanguard";
  if (level >= 6) return "Rising";
  return "Rookie";
}

const SURFACE_BRIEF: Record<Surface, string> = {
  profile:
    "User is viewing their Identity / Profile. Anchor on who they are becoming, tier momentum, and the next level unlock.",
  store:
    "User is in the ILWIR Store. Anchor on how their XP unlocks discounts and exclusive jersey drops — connect tier → reward code → wardrobe.",
  rewards:
    "User is on the Rewards screen. Anchor on the next discount tier and the gap to unlock it. Make the XP-to-reward bridge feel earned.",
  sessions:
    "User is browsing sessions. Anchor on the brotherhood, attendance streak, and squad sharpness.",
  home: "User is on Home. Anchor on the day's pulse — prayer + pitch + brotherhood as one ecosystem.",
  clubs: "User is in Clubs. Anchor on loyalty, badge, brotherhood forming around them.",
  deen: "User is in Deen. Anchor on quiet discipline — Iman compounds like XP.",
  chats: "User is in Chats. Anchor on the brotherhood lines, voice of the squad.",
  tournaments: "User is in Tournaments. Anchor on the bracket, the cup, championship hunger.",
};

// Server-side safety filter — disallow profanity, slurs, hype clichés,
// emojis, hashtags, and anything off-brand. Returns null if line is safe,
// otherwise a short reason string.
const DISALLOWED_PATTERNS: { rx: RegExp; reason: string }[] = [
  {
    rx: /\b(f[\W_]*u[\W_]*c[\W_]*k|sh[\W_]*i[\W_]*t|b[\W_]*i[\W_]*t[\W_]*c[\W_]*h|a[\W_]*s[\W_]*s(hole)?|d[\W_]*a[\W_]*m[\W_]*n|c[\W_]*r[\W_]*a[\W_]*p)\b/i,
    reason: "profanity",
  },
  {
    rx: /\b(kill|die|hate|stupid|loser|trash|worthless|suck[s]?)\b/i,
    reason: "negative_tone",
  },
  {
    rx: /\b(grind(ing)?|hustle|no\s*pain|beast\s*mode|crush\s*it|let'?s\s*go)\b/i,
    reason: "cliche",
  },
  { rx: /(#[\w]+|@[\w]+)/, reason: "hashtag_or_mention" },
  { rx: /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, reason: "emoji" },
  { rx: /\b(http|www\.)/i, reason: "url" },
  { rx: /(.)\1{4,}/, reason: "spam_repeat" },
];
function safetyCheck(line: string): string | null {
  if (!line || line.length < 6 || line.length > 220) return "length";
  for (const { rx, reason } of DISALLOWED_PATTERNS) if (rx.test(line)) return reason;
  return null;
}

async function logMotivationEvent(supabase: any, userId: string, props: Record<string, unknown>) {
  try {
    await supabase.from("analytics_events").insert({
      name: "personal_motivation",
      user_id: userId,
      props,
    });
  } catch {
    // never fail user request because of analytics
  }
}

function fallbackLine(surface: Surface, level: number, tier: string): string {
  const next = REWARDS_CATALOG.find((r) => r.level > level);
  if (surface === "store" && next)
    return `${next.percent}% off waits ${next.level - level} levels away — keep earning.`;
  if (surface === "rewards" && next)
    return `Lv ${next.level} unlocks ${next.percent}% off ${next.label}. Close the gap.`;
  if (surface === "profile")
    return `${tier} tier · Lv ${level}. The next chapter is yours to write.`;
  return `Stay ready, ${tier}. The ecosystem is leveling up around you.`;
}

const MOTIVATION_ALERT_WINDOW_MS = 5 * 60 * 1000;
const MOTIVATION_ALERT_THRESHOLD = 3;
let motivationRuntimeIssues: number[] = [];
let lastMotivationAlertBucket = "";

type MotivationIssueRecord = {
  at: string;
  reason: string;
  requestId: string | null;
  sessionId: string | null;
  userId: string | null;
  path: string | null;
  method: string | null;
  userAgent: string | null;
  surface: string | null;
  message: string | null;
};
const MOTIVATION_ISSUE_BUFFER_MAX = 100;
const motivationIssueBuffer: MotivationIssueRecord[] = [];

export function __resetPersonalMotivationRuntimeStateForTests() {
  motivationRuntimeIssues = [];
  lastMotivationAlertBucket = "";
  motivationIssueBuffer.length = 0;
}

function recordIssueSnapshot(reason: string, detail: Record<string, unknown>) {
  const rec: MotivationIssueRecord = {
    at: new Date().toISOString(),
    reason,
    requestId: (detail.requestId as string) ?? null,
    sessionId: (detail.sessionId as string) ?? null,
    userId: (detail.userId as string) ?? null,
    path: (detail.path as string) ?? null,
    method: (detail.method as string) ?? null,
    userAgent: (detail.userAgent as string) ?? null,
    surface: (detail.motivationSurface as string) ?? null,
    message: (detail.message as string) ?? null,
  };
  motivationIssueBuffer.unshift(rec);
  if (motivationIssueBuffer.length > MOTIVATION_ISSUE_BUFFER_MAX) {
    motivationIssueBuffer.length = MOTIVATION_ISSUE_BUFFER_MAX;
  }
  // Persist so admins can still see errors after a redeploy. Fire-and-forget
  // — never fail the caller because logging failed.
  try {
    const write = supabaseAdmin.from("personal_motivation_errors").insert({
      at: rec.at,
      reason: rec.reason,
      request_id: rec.requestId,
      session_id: rec.sessionId,
      user_id: rec.userId,
      path: rec.path,
      method: rec.method,
      user_agent: rec.userAgent,
      surface: rec.surface,
      message: rec.message,
    });
    void Promise.resolve(write).then(({ error }) => {
      if (error) console.warn("[personal-motivation] persist error log failed", error.message);
    });
  } catch (error) {
    console.warn("[personal-motivation] persist error log unavailable", error);
  }
}

function requestMeta() {
  let request: Request | undefined;
  try {
    request = getRequest();
  } catch {
    request = undefined;
  }
  const url = request?.url ? new URL(request.url) : null;
  const requestId =
    request?.headers?.get("x-request-id") ?? request?.headers?.get("cf-ray") ?? crypto.randomUUID();

  const authHeader = request?.headers?.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  const sessionId = token ? token.slice(-12) : null;

  return {
    request,
    meta: {
      requestId,
      method: request?.method ?? "UNKNOWN",
      path: url?.pathname ?? "unknown",
      hasAuthHeader: !!request?.headers?.get("authorization"),
      userAgent: request?.headers?.get("user-agent")?.slice(0, 120) ?? null,
      sessionId,
    },
  };
}

function structuredLog(
  level: "info" | "warn" | "error",
  event: string,
  detail: Record<string, unknown>,
) {
  const payload = { event, surface: "personal-motivation", ...detail };
  console[level](`[personal-motivation] ${event}`, JSON.stringify(payload));
}

async function recordMotivationRuntimeIssue(reason: string, detail: Record<string, unknown>) {
  const now = Date.now();
  motivationRuntimeIssues = motivationRuntimeIssues.filter(
    (t) => now - t < MOTIVATION_ALERT_WINDOW_MS,
  );
  motivationRuntimeIssues.push(now);

  recordIssueSnapshot(reason, detail);

  structuredLog("warn", "runtime_issue", {
    reason,
    windowMs: MOTIVATION_ALERT_WINDOW_MS,
    count: motivationRuntimeIssues.length,
    ...detail,
  });

  if (motivationRuntimeIssues.length < MOTIVATION_ALERT_THRESHOLD) return;
  const bucket = `${Math.floor(now / MOTIVATION_ALERT_WINDOW_MS)}:${reason}`;
  if (bucket === lastMotivationAlertBucket) return;
  lastMotivationAlertBucket = bucket;

  const alert = {
    type: "personal_motivation.runtime_spike",
    reason,
    count: motivationRuntimeIssues.length,
    threshold: MOTIVATION_ALERT_THRESHOLD,
    windowMs: MOTIVATION_ALERT_WINDOW_MS,
    sample: detail,
  };
  console.warn("[personal-motivation-alert] runtime spike", JSON.stringify(alert));

  const webhookUrl = process.env.PERSONAL_MOTIVATION_ALERT_WEBHOOK_URL;
  if (!webhookUrl || !/^https:\/\//i.test(webhookUrl)) return;
  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(alert),
    });
  } catch (error) {
    structuredLog("warn", "alert_webhook_failed", {
      reason,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

function safeFallback(surface: Surface, code: MotivationFallbackCode, message: string) {
  return {
    message: fallbackLine(surface, 1, "Rookie"),
    source: "fallback" as const,
    fallback: true as const,
    error: { code, message },
    level: 1,
    tier: "Rookie",
    xp: 0,
    next: REWARDS_CATALOG[0],
  };
}

export const getPersonalMotivation = createServerFn({ method: "POST" })
  .inputValidator((d: { surface: unknown; reroll?: unknown }) =>
    z.object({ surface: z.enum(SURFACES), reroll: z.boolean().optional() }).parse(d),
  )
  .handler(async ({ data }) => {
    const surface = data.surface as Surface;
    const isReroll = data.reroll === true;
    const { request, meta } = requestMeta();
    const baseMeta = { ...meta, motivationSurface: surface };
    let activeUserId: string | null = null;

    try {
      const SUPABASE_URL = process.env.SUPABASE_URL;
      const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;

      if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
        await recordMotivationRuntimeIssue("server_config_missing", baseMeta);
        return safeFallback(
          surface,
          "SERVER_CONFIG_MISSING",
          "Personal motivation is temporarily unavailable.",
        );
      }

      const authHeader = request?.headers?.get("authorization") ?? "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
      if (!token) {
        await recordMotivationRuntimeIssue("auth_context_missing", baseMeta);
        return safeFallback(
          surface,
          "AUTH_CONTEXT_MISSING",
          "Sign in to unlock your personalized line.",
        );
      }

      const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: {
          storage: undefined,
          persistSession: false,
          autoRefreshToken: false,
        },
      });

      const { data: claimsData, error: claimsError } = await supabase.auth.getClaims(token);
      const userId = claimsData?.claims?.sub;
      if (claimsError || !userId) {
        await recordMotivationRuntimeIssue("auth_claims_invalid", {
          ...baseMeta,
          authError: claimsError?.message ?? null,
        });
        return safeFallback(surface, "AUTH_CLAIMS_INVALID", "Your session needs a quick refresh.");
      }
      activeUserId = userId;

      // Pull user context in parallel. All queries are tolerant — missing
      // tables/rows just collapse to neutral defaults.
      const [xpRes, partsRes, profileRes, achRes, rewardsHistRes] = await Promise.all([
        excludeNonXpReasons(
          supabase
            .from("xp_events")
            .select("amount,reason,created_at")
            .eq("user_id", userId),
        )
          .order("created_at", { ascending: false })
          // Match getIdentity/getRewards. The previous 60-event cap made
          // established players appear at a lower level on this surface.
          .limit(50000),
        supabase
          .from("session_participants")
          .select("status, session:session_id(sports(name))")
          .eq("user_id", userId)
          .limit(80),
        supabase.from("profiles_private").select("location").eq("id", userId).maybeSingle(),
        supabase
          .from("user_achievements")
          .select("code,unlocked_at")
          .eq("user_id", userId)
          .order("unlocked_at", { ascending: false })
          .limit(5),
        supabase
          .from("reward_unlocks")
          .select("reward_code,level,percent,label")
          .eq("user_id", userId)
          .order("level", { ascending: false }),
      ]);

      const xpRows: any[] = xpRes.data ?? [];
      const xp = xpRows.reduce((a, r) => a + (r.amount ?? 0), 0);
      const { level, xpIntoLevel, xpForNext } = levelFromXp(xp);
      const tier = tierFromLevel(level);
      const next = REWARDS_CATALOG.find((r) => r.level > level);

      // Sport tally + streak signal (distinct days in last 14d).
      const tally = new Map<string, number>();
      let attended = 0,
        hosted = 0;
      for (const r of (partsRes.data ?? []) as any[]) {
        const n = r?.session?.sports?.name;
        if (n) tally.set(n, (tally.get(n) ?? 0) + 1);
        if (r.status === "attended") attended++;
      }
      const recentDays = new Set<string>();
      const cutoff = Date.now() - 14 * 86400_000;
      for (const e of xpRows) {
        if (e.reason === "session_hosted") hosted++;
        const t = new Date(e.created_at).getTime();
        if (t >= cutoff) recentDays.add(new Date(e.created_at).toISOString().slice(0, 10));
      }
      const topSports = [...tally.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([n]) => n);
      const unlockedRewards = (rewardsHistRes.data ?? []).map(
        (r: any) => `${r.percent}% (${r.reward_code})`,
      );
      const recentAchievements = (achRes.data ?? []).map((a: any) => a.code);

      // R140: Zero-LLM deterministic XP & reward copy on /store to stop Lovable AI
      // credit burn on storefront browsing while keeping tier/reward context personal.
      if (surface === "store") {
        const storeLine = next
          ? `${tier} Lv ${level} — ${Math.max(0, next.level - level)} level${next.level - level === 1 ? "" : "s"} to unlock ${next.percent}% off ${next.label}.`
          : unlockedRewards.length > 0
            ? `${tier} Lv ${level} — your unlocked store rewards are ready at checkout.`
            : `${tier} Lv ${level} — every match compounds your ILWIR store perks.`;
        return {
          message: storeLine,
          source: "fallback" as const,
          level,
          tier,
          xp,
          next,
        };
      }

      // R140/R141: Check 24h DB cache per (user_id, surface, level) before calling Lovable AI,
      // and enforce daily reroll cap (<= 2/day) so repeated clicks never burn credits.
      const todayIso = new Date().toISOString().slice(0, 10);
      let nextRerollCount = 0;
      try {
        const { data: cached } = await (supabaseAdmin as any)
          .from("personal_motivation_cache")
          .select("message, expires_at, reroll_date, reroll_count")
          .eq("user_id", userId)
          .eq("surface", surface)
          .eq("level", level)
          .maybeSingle();
        const sameDay = String(cached?.reroll_date ?? "").slice(0, 10) === todayIso;
        const usedRerolls = sameDay ? Number(cached?.reroll_count ?? 0) : 0;
        const cacheFresh =
          Boolean(cached?.message) &&
          Boolean(cached?.expires_at) &&
          new Date(cached.expires_at).getTime() > Date.now();
        if (cacheFresh && (!isReroll || usedRerolls >= 2)) {
          return {
            message: String(cached.message),
            source: "ai" as const,
            cached: true as const,
            rerollCapped: isReroll && usedRerolls >= 2,
            level,
            tier,
            xp,
            next,
          };
        }
        nextRerollCount = isReroll ? usedRerolls + 1 : usedRerolls;
      } catch {
        // Cache table not yet deployed — proceed cleanly.
      }

      const apiKey = process.env.LOVABLE_API_KEY;
      if (!apiKey) {
        await logMotivationEvent(supabase, userId, {
          surface,
          source: "fallback",
          reason: "no_api_key",
          level,
          tier,
          xp,
        });
        return {
          message: fallbackLine(surface, level, tier),
          source: "fallback" as const,
          level,
          tier,
          xp,
          next,
        };
      }

      const ctxLines = [
        `Tier: ${tier} (Lv ${level}, ${xp} XP, ${xpIntoLevel}/${xpForNext} into next)`,
        next
          ? `Next reward: Lv ${next.level} → ${next.percent}% off "${next.label}"`
          : "All discount tiers unlocked.",
        topSports.length ? `Top sports: ${topSports.join(", ")}` : "Sport identity still forming.",
        `Sessions attended: ${attended} · hosted: ${hosted}`,
        `Active days (14d): ${recentDays.size}`,
        unlockedRewards.length
          ? `Unlocked discount codes: ${unlockedRewards.join(", ")}`
          : "No discount codes unlocked yet.",
        recentAchievements.length ? `Recent achievements: ${recentAchievements.join(", ")}` : "",
        profileRes.data?.location ? `Region: ${profileRes.data.location}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      const prompt = `${SURFACE_BRIEF[surface]}

User context:
${ctxLines}

Write ONE motivational line (max 18 words) for this ${surface} surface.
Tone: elite, sporty, calm-confident, Islamic brotherhood undertone, premium luxury sports-tech.
Rules: no emojis, no quotes, no hashtags, no clichés ("keep grinding"), no exclamation marks.
Reference at least ONE concrete user-context detail (their tier, next reward, top sport, streak, or unlocked code) so the line feels personal.
End with a period.`;

      const startedAt = Date.now();
      let httpStatus: number | null = null;
      let errorReason: string | null = null;
      try {
        const r = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "google/gemini-3-flash-preview",
            // Cost guard: a single short motivation line. Unbounded output was the default
            // on every AI call in the app, so a runaway generation billed
            // for tokens nobody reads.
            max_tokens: 400,
            messages: [
              {
                role: "system",
                content:
                  "You are the ILWIR Sports motivational engine. Output one short cinematic line, plain text only. No emojis, no hashtags, no profanity, no clichés.",
              },
              { role: "user", content: prompt },
            ],
          }),
        });
        httpStatus = r.status;
        if (!r.ok) {
          errorReason = `http_${r.status}`;
        } else {
          const j: any = await r.json();
          const raw: string = j?.choices?.[0]?.message?.content ?? "";
          const cleaned =
            raw
              .replace(/["“”`]/g, "")
              .replace(/^\s*[-•*]\s*/, "")
              .trim()
              .split("\n")[0]
              ?.slice(0, 200) || "";
          if (!cleaned) {
            errorReason = "empty_completion";
          } else {
            const unsafe = safetyCheck(cleaned);
            if (unsafe) {
              errorReason = `unsafe_${unsafe}`;
            } else {
              const latencyMs = Date.now() - startedAt;
              // Persist into 24h DB cache (best-effort; never blocks response).
              try {
                await (supabaseAdmin as any)
                  .from("personal_motivation_cache")
                  .upsert(
                    {
                      user_id: userId,
                      surface,
                      level,
                      message: cleaned,
                      source: "ai",
                      reroll_date: todayIso,
                      reroll_count: nextRerollCount,
                      updated_at: new Date().toISOString(),
                      expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
                    },
                    { onConflict: "user_id,surface,level" },
                  );
              } catch {
                // Ignore if cache table is not yet present.
              }
              await logMotivationEvent(supabase, userId, {
                surface,
                source: "ai",
                level,
                tier,
                xp,
                latency_ms: latencyMs,
                http_status: httpStatus,
              });
              return {
                message: cleaned,
                source: "ai" as const,
                level,
                tier,
                xp,
                next,
              };
            }
          }
        }
      } catch (e: any) {
        errorReason = `exception_${(e?.name ?? "Error").toString().slice(0, 40)}`;
      }

      const latencyMs = Date.now() - startedAt;
      await logMotivationEvent(supabase, userId, {
        surface,
        source: "fallback",
        reason: errorReason ?? "unknown",
        level,
        tier,
        xp,
        latency_ms: latencyMs,
        http_status: httpStatus,
      });
      return {
        message: fallbackLine(surface, level, tier),
        source: "fallback" as const,
        fallback: true as const,
        level,
        tier,
        xp,
        next,
      };
    } catch (error) {
      await recordMotivationRuntimeIssue("service_failed", {
        ...baseMeta,
        userId: activeUserId,
        message: error instanceof Error ? error.message : String(error),
      });
      return safeFallback(surface, "SERVICE_FAILED", "Personal motivation is in recovery mode.");
    }
  });

/**
 * Admin-only: read the most recent in-process personal-motivation runtime
 * issues for the admin "errors" page. Limited to admins via `user_roles`.
 */
export const getRecentPersonalMotivationIssues = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { limit?: number }) =>
    z.object({ limit: z.number().int().min(1).max(500).optional() }).parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const { data: roles, error } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    const isAdmin = hasAdminAuthority((roles ?? []).map((r: any) => r.role));
    if (!isAdmin) throw new Error("Admin access required");
    const limit = data.limit ?? 50;

    // Prefer DB-persisted rows (survive redeploys). Fall back to in-memory if
    // the query fails for any reason.
    const { data: rows, error: readErr } = await supabaseAdmin
      .from("personal_motivation_errors")
      .select(
        "at, reason, request_id, session_id, user_id, path, method, user_agent, surface, message",
      )
      .order("at", { ascending: false })
      .limit(limit);
    if (readErr) {
      return {
        issues: motivationIssueBuffer.slice(0, limit),
        bufferMax: MOTIVATION_ISSUE_BUFFER_MAX,
      };
    }
    const issues: MotivationIssueRecord[] = (rows ?? []).map((r: any) => ({
      at: r.at,
      reason: r.reason,
      requestId: r.request_id,
      sessionId: r.session_id,
      userId: r.user_id,
      path: r.path,
      method: r.method,
      userAgent: r.user_agent,
      surface: r.surface,
      message: r.message,
    }));
    return { issues, bufferMax: 500 };
  });
