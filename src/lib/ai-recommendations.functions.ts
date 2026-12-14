import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { aiRecommendationsEnabled } from "@/lib/ai-flag.server";
import { rankRecommendations, type RankCandidate } from "@/lib/recommendation-rank";

/**
 * AI re-ranking via Lovable AI Gateway (Gemini 3 Flash preview).
 *
 * Given a candidate pool of upcoming sessions plus the caller's recent
 * activity + preferences, ask the model to surface the 5 best matches
 * with a one-line "why" string for each. Cached per-user for 10 minutes
 * (in-memory) to limit token spend.
 *
 * Returns `{ recommendations: { sessionId, reason }[] }`. Falls back to
 * an empty array on any upstream / parsing error so the UI degrades
 * gracefully to the heuristic rails.
 */

const CandidateSchema = z.object({
  id: z.string(),
  title: z.string().nullable().optional(),
  sport: z.string().nullable().optional(),
  start_at: z.string(),
  venue: z.string().nullable().optional(),
  distance_km: z.number().nullable().optional(),
  spots_left: z.number().nullable().optional(),
  capacity: z.number().nullable().optional(),
  min_skill: z.string().nullable().optional(),
  fee_cents: z.number().nullable().optional(),
  friends_joined: z.number().nullable().optional(),
  // Deterministic facts forwarded from the client so the model can't
  // hallucinate weekday / time band / distance copy.
  weekday: z.string().nullable().optional(),
  time_band: z.string().nullable().optional(),
  is_today: z.boolean().nullable().optional(),
  is_tomorrow: z.boolean().nullable().optional(),
  distance_bucket: z.string().nullable().optional(),
});

const InputSchema = z.object({
  candidates: z.array(CandidateSchema).min(1).max(40),
});

type CacheEntry = { at: number; value: { sessionId: string; reason: string }[] };
const cache = new Map<string, CacheEntry>();
const TTL_MS = 10 * 60 * 1000;

export const getAiRecommendations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => InputSchema.parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;

    const cached = cache.get(userId);
    if (cached && Date.now() - cached.at < TTL_MS) {
      return { recommendations: cached.value, cached: true };
    }

    // Pull recent user signals (last 20 joined + viewed) for personalization.
    const [profileRes, joinedRes, viewedRes, prefsRes] = await Promise.all([
      // `country` is REVOKED from the authenticated role on profiles (migration
      // 20260815072840). Selecting it made Postgres reject the WHOLE query
      // ("permission denied for table profiles"), which also dropped display_name
      // + city and logged an error on every signed-in recs call. City is the
      // location signal the model actually uses; country stays server-only.
      supabase.from("profiles").select("display_name,city").eq("id", userId).maybeSingle(),
      supabase
        .from("session_participants")
        .select("sessions(title,start_at,sports(name))")
        .eq("user_id", userId)
        .in("status", ["joined", "attended"])
        .order("joined_at", { ascending: false })
        .limit(20),
      supabase
        .from("session_views")
        .select("sessions(title,sports(name))")
        .eq("user_id", userId)
        .order("viewed_at", { ascending: false })
        .limit(20),
      supabase.from("user_sport_prefs").select("*").eq("user_id", userId).maybeSingle(),
    ]);

    const profile = profileRes.data ?? {};
    const recentJoined = (joinedRes.data ?? [])
      .map((r: any) => r.sessions)
      .filter(Boolean)
      .map((s: any) => ({ title: s.title, sport: s.sports?.name, when: s.start_at }));
    const recentViewed = (viewedRes.data ?? [])
      .map((r: any) => r.sessions)
      .filter(Boolean)
      .map((s: any) => ({ title: s.title, sport: s.sports?.name }));
    const prefs = prefsRes.data ?? null;

    // Default path: rank locally, caption with deterministicReason. Same rules,
    // same order, no network call and no credits. The AI path below only runs
    // when AI_RECOMMENDATIONS_ENABLED is an explicit yes.
    if (!aiRecommendationsEnabled()) {
      const recommendations = rankRecommendations(data.candidates as unknown as RankCandidate[], {
        joinedSports: recentJoined.map((r: any) => r.sport).filter(Boolean),
        viewedSports: recentViewed.map((r: any) => r.sport).filter(Boolean),
        preferredTimeBands: ((prefs as any)?.preferred_time_bands ?? []) as string[],
        skillLevel: ((prefs as any)?.skill_level ?? null) as string | null,
      });
      return { recommendations, cached: false, source: "local" };
    }

    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) {
      return { recommendations: [], cached: false, error: "no_api_key" };
    }

    const systemPrompt = `You are the personalization caption writer for a sports community app.

CRITICAL RULES — backend data is the ONLY source of truth:
- NEVER invent or rephrase the weekday. If you mention a day, use the candidate's "weekday" field exactly.
- NEVER invent the time band. Only use "morning", "afternoon", "evening", or "late night" if it matches "time_band".
- NEVER say "today" unless is_today=true. NEVER say "tonight" unless is_today=true AND time_band is "evening" or "late_night". NEVER say "tomorrow" unless is_tomorrow=true.
- NEVER say "nearby" or "near you" unless distance_bucket is "close" or "nearby".
- NEVER claim a friend/teammate count higher than friends_joined.
- NEVER invent venue, sport, or capacity numbers.
- If you can't write a caption that obeys these rules, set "reason" to an empty string for that pick.

Rank candidates by fit (favorite sport, time band match, low distance, friends_joined, urgency from spots_left, skill match). Return up to 5 picks.

The "reason" must be one short, human-toned sentence (max 90 chars), no emojis. Prefer phrasing that surfaces the matched signal: "Your usual <sport> session", "<N> teammates joined", "Only <N> spots left", "Matches your <weekday> <time_band> window".`;

    const userPayload = {
      now_iso: new Date().toISOString(),
      profile: { city: profile.city },
      preferences: prefs,
      recently_joined: recentJoined,
      recently_viewed: recentViewed,
      candidates: data.candidates,
    };

    try {
      const upstream = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-3-flash-preview",
          // Cost guard: a ranked JSON list of session ids + reasons. Unbounded output was the default
          // on every AI call in the app, so a runaway generation billed
          // for tokens nobody reads.
          max_tokens: 900,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: JSON.stringify(userPayload) },
          ],
          tools: [
            {
              type: "function",
              function: {
                name: "rank_sessions",
                description: "Return ranked session picks for the user.",
                parameters: {
                  type: "object",
                  properties: {
                    picks: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          sessionId: { type: "string" },
                          reason: { type: "string" },
                        },
                        required: ["sessionId", "reason"],
                        additionalProperties: false,
                      },
                    },
                  },
                  required: ["picks"],
                  additionalProperties: false,
                },
              },
            },
          ],
          tool_choice: { type: "function", function: { name: "rank_sessions" } },
        }),
      });

      if (!upstream.ok) {
        if (upstream.status === 429) {
          return { recommendations: [], cached: false, error: "rate_limited" };
        }
        if (upstream.status === 402) {
          return { recommendations: [], cached: false, error: "payment_required" };
        }
        return { recommendations: [], cached: false, error: `upstream_${upstream.status}` };
      }

      const json: any = await upstream.json();
      const call = json?.choices?.[0]?.message?.tool_calls?.[0];
      const argsRaw = call?.function?.arguments;
      if (!argsRaw) return { recommendations: [], cached: false, error: "no_tool_call" };

      const parsed = JSON.parse(argsRaw);
      const validIds = new Set(data.candidates.map((c) => c.id));
      const picks: { sessionId: string; reason: string }[] = (parsed.picks ?? [])
        .filter(
          (p: any) =>
            p &&
            typeof p.sessionId === "string" &&
            validIds.has(p.sessionId) &&
            typeof p.reason === "string",
        )
        .slice(0, 5)
        .map((p: any) => ({ sessionId: p.sessionId, reason: p.reason.slice(0, 120) }));

      cache.set(userId, { at: Date.now(), value: picks });
      return { recommendations: picks, cached: false };
    } catch (err) {
      console.error("ai-recommendations error", err);
      return { recommendations: [], cached: false, error: "exception" };
    }
  });
