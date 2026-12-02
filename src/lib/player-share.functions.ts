import { createServerFn } from "@tanstack/react-start";
import { pickReferralTarget, type ReferralTarget } from "@/lib/referral-link-target";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { throwFriendlyDataError } from "@/lib/data-errors";

/**
 * PLAYER SHARE — separate from the host share system.
 * Provides:
 *  - recordPlayerShare     → DB row + unique referral token (1 XP)
 *  - recordShareReferral   → credit a sharer when someone joins via their token (5 XP)
 *  - generatePlayerShareCaption → AI caption with template-pool fallback
 *  - getCommunityBuilderStats   → shares / referrals / level for the current user
 */

export type PlayerShareMood = "joined" | "squad_needed" | "last_spots" | "live" | "mvp_completed";

export type PlayerShareChannel =
  | "whatsapp"
  | "instagram"
  | "copy"
  | "download"
  | "native"
  | "other";

// ── Curated template pool (mood × sport-agnostic). Used as instant fallback
// and as the entropy source so the UI always shows something premium. ────
const TEMPLATES: Record<PlayerShareMood, string[]> = {
  joined: [
    "Pulled up with good energy ⚡",
    "Workrate over excuses.",
    "Locked in. Let's move.",
    "Built different. Built together.",
    "Strong body. Strong iman.",
    "Showing up is the standard.",
  ],
  squad_needed: [
    "Need brothers tonight ⚡",
    "Squad incomplete — fill the gap.",
    "Pull up. Bring the energy.",
    "Roll deep. Run harder.",
    "Brothers wanted. Bring intentions.",
    "We move better together.",
  ],
  last_spots: [
    "Last spots before lock.",
    "Final call. Don't sleep on it.",
    "Spots closing — claim yours.",
    "Window is shutting ⚡",
    "Lock in before it's gone.",
  ],
  live: [
    "Built with workrate. Playing now.",
    "Live energy. Real brothers.",
    "On the pitch. Phones down.",
    "Sweat is the proof.",
    "Right now. Right here.",
  ],
  mvp_completed: [
    "Another one logged. Alhamdulillah.",
    "Discipline doesn't take days off.",
    "Built quietly. Played loudly.",
    "Workrate paid. Streak intact.",
    "Real recognises real.",
  ],
};

function fallbackCaption(mood: PlayerShareMood, seed: string): string {
  const pool = TEMPLATES[mood];
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h << 5) - h + seed.charCodeAt(i);
  return pool[Math.abs(h) % pool.length];
}

export function buildDeterministicShareCaption(input: {
  sessionId: string;
  mood: PlayerShareMood;
  sport?: string | null;
  spotsLeft?: number | null;
  variantIndex?: number;
}): string {
  const pool = [...TEMPLATES[input.mood]];
  const sport = (input.sport ?? "").trim();
  if (sport && input.mood === "joined") {
    pool.unshift(`Locked in for ${sport}. Let's move.`);
  } else if (sport && input.mood === "squad_needed") {
    pool.unshift(`${sport} squad needed — pull up.`);
  } else if (
    typeof input.spotsLeft === "number" &&
    input.spotsLeft > 0 &&
    input.spotsLeft <= 5 &&
    input.mood === "last_spots"
  ) {
    pool.unshift(`Only ${input.spotsLeft} spot${input.spotsLeft === 1 ? "" : "s"} left — lock in.`);
  }
  const seed = `${input.sessionId}:${input.mood}`;
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h << 5) - h + seed.charCodeAt(i);
  const idx = (Math.abs(h) + (input.variantIndex ?? 0)) % pool.length;
  return pool[idx];
}

// 7-day in-process cache + per-user daily cap (max 3 AI refinements/day) so
// opening the share sheet or toggling moods NEVER burns Lovable AI credits.
const AI_CAPTION_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const aiCaptionCache = new Map<string, { line: string; at: number }>();
const aiUserDailyUsage = new Map<string, { day: string; count: number }>();
const MAX_AI_REFINEMENTS_PER_DAY = 3;

// ─────────────────────────────────────────────────────────────────────────
// 1. Share caption (0-credit deterministic by default; opt-in cached AI polish)
// ─────────────────────────────────────────────────────────────────────────
const CaptionInput = z.object({
  sessionId: z.string().uuid(),
  mood: z.enum(["joined", "squad_needed", "last_spots", "live", "mvp_completed"]),
  sport: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
  spotsLeft: z.number().nullable().optional(),
  capacity: z.number().nullable().optional(),
  joined: z.number().nullable().optional(),
  hostName: z.string().nullable().optional(),
  playerName: z.string().nullable().optional(),
  /** Explicitly opt in to Lovable AI polish; defaults to false (0 AI credits). */
  useAi: z.boolean().optional().default(false),
  variantIndex: z.number().int().min(0).max(50).optional(),
});

/**
 * R165: Deterministic post-validator for AI-generated share poster captions.
 * Rejects markdown bleed (`*`, `**`, `:`, quotes), apparel hallucinations (`shirts`/`jerseys`),
 * truncated dangling endings, and low-spot scarcity hallucinations when `spotsLeft > 10`.
 */
export function validateShareCaption(raw: string, spotsLeft: number | null | undefined): string | null {
  if (!raw || /[*_`#:\[\]{}"“”]/.test(raw)) return null;
  const line = raw
    .replace(/^['\s]+|['\s.!?]+$/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 80)
    .trim();
  if (!line) return null;
  const words = line.split(" ");
  if (words.length < 2 || words.length > 9) return null;
  if (/\b(shirt|shirts|jersey|jerseys|kit|kits)\b/i.test(line)) return null;
  if (/\b(the|a|an|and|or|to|for|of|with|in|on|at)$/i.test(line)) return null;
  if (typeof spotsLeft === "number" && spotsLeft > 10) {
    if (/\b(only|just|last|final)\b/i.test(line) && /\b(one|two|three|four|five|1|2|3|4|5)\b/i.test(line)) {
      return null;
    }
  }
  return line;
}

export const generatePlayerShareCaption = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => CaptionInput.parse(d))
  .handler(async ({ data, context }) => {
    const template = buildDeterministicShareCaption({
      sessionId: data.sessionId,
      mood: data.mood,
      sport: data.sport,
      spotsLeft: data.spotsLeft,
      variantIndex: data.variantIndex,
    });

    // Zero-AI-credit default path: deterministic contextual captions cost 0 credits.
    if (!data.useAi) {
      return { line: template, source: "template" as const };
    }

    const spotsBucket =
      data.spotsLeft == null ? "u" : data.spotsLeft <= 3 ? "low" : data.spotsLeft <= 10 ? "mid" : "high";
    const cacheKey = `${data.sessionId}:${data.mood}:${spotsBucket}`;
    const cached = aiCaptionCache.get(cacheKey);
    if (cached && Date.now() - cached.at < AI_CAPTION_CACHE_TTL_MS) {
      return { line: cached.line, source: "ai" as const };
    }

    const userId = String((context as any)?.userId ?? "anon");
    const today = new Date().toISOString().slice(0, 10);
    const usage = aiUserDailyUsage.get(userId);
    if (usage && usage.day === today && usage.count >= MAX_AI_REFINEMENTS_PER_DAY) {
      return { line: template, source: "template" as const };
    }

    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) {
      return { line: template, source: "template" as const };
    }

    const moodIntent: Record<PlayerShareMood, string> = {
      joined: "the player just joined; tone = identity + squad pride",
      squad_needed: "session needs more players; tone = recruitment energy, rally the squad",
      last_spots: "very few spots remain; tone = urgency, premium FOMO",
      live: "session is live right now; tone = action, on-the-pitch energy",
      mvp_completed: "session ended; tone = quiet prestige + gratitude",
    };

    const prompt = `You write ONE short line (3 to 7 plain words) for ILWIR — a premium Muslim athlete movement.
Identity: elite, squad unity, workrate, calm power.
STRICT RULES: Plain words ONLY. No markdown (*, **, :), no quotes, no hashtags, no emojis, no trailing period.
NEVER mention shirts, jerseys, or kits. NEVER confuse joined players with remaining spots.
Mood: ${moodIntent[data.mood]}
Sport: ${data.sport ?? "sport"} | Title: ${data.title ?? "session"} | Spots STILL OPEN: ${data.spotsLeft ?? "?"} of ${data.capacity ?? "?"}
Player: ${data.playerName ?? "player"} | Host: ${data.hostName ?? "host"}
Return ONLY the plain line, nothing else.`;

    try {
      const r = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          max_tokens: 80,
          messages: [
            {
              role: "system",
              content: "Return only 3 to 7 plain words. No markdown, no colons, no quotes, no prose.",
            },
            { role: "user", content: prompt },
          ],
        }),
      });
      if (!r.ok) return { line: template, source: "template" as const };
      const j = await r.json();
      const raw: string = j?.choices?.[0]?.message?.content ?? "";
      const line = validateShareCaption(raw, data.spotsLeft);
      if (!line) {
        return { line: template, source: "template" as const };
      }
      aiCaptionCache.set(cacheKey, { line, at: Date.now() });
      aiUserDailyUsage.set(userId, {
        day: today,
        count: usage && usage.day === today ? usage.count + 1 : 1,
      });
      return { line, source: "ai" as const };
    } catch {
      return { line: template, source: "template" as const };
    }
  });

// ─────────────────────────────────────────────────────────────────────────
// 2. Record a share (creates token + 1 XP)
// ─────────────────────────────────────────────────────────────────────────
const RecordShareInput = z.object({
  sessionId: z.string().uuid(),
  mood: z.enum(["joined", "squad_needed", "last_spots", "live", "mvp_completed"]),
  channel: z.enum(["whatsapp", "instagram", "copy", "download", "native", "other"]),
  caption: z.string().max(600).optional().nullable(),
  captionSource: z.enum(["ai", "template", "custom"]).optional().nullable(),
});

export const recordPlayerShare = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => RecordShareInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context as { supabase: any };
    const { data: rows, error } = await supabase.rpc("record_player_share", {
      _session_id: data.sessionId,
      _mood: data.mood,
      _channel: data.channel,
      _caption: data.caption ?? null,
      _caption_source: data.captionSource ?? "template",
    });
    if (error) throw new Error(error.message);
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row?.token) throw new Error("Share creation failed");
    return { id: row.id as string, token: row.token as string };
  });

// ─────────────────────────────────────────────────────────────────────────
// 3. Record a referral (someone joined via a share token)
// ─────────────────────────────────────────────────────────────────────────
export const recordShareReferral = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ token: z.string().min(8).max(64) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context as { supabase: any };
    const { data: res, error } = await supabase.rpc("record_share_referral", {
      _token: data.token,
    });
    if (error) throw new Error(error.message);
    return res as {
      ok: boolean;
      recorded?: boolean;
      self?: boolean;
      session_id?: string;
      reason?: string;
    };
  });

// ─────────────────────────────────────────────────────────────────────────
// 4. Community builder stats (shares + referrals + level)
// ─────────────────────────────────────────────────────────────────────────
export const getCommunityBuilderStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => d ?? {})
  .handler(async ({ context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data, error } = await supabase
      .from("community_builder_stats")
      .select("shares_count, referrals_count, builder_level")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throwFriendlyDataError("community_builder_stats", error);
    return {
      shares: (data?.shares_count as number) ?? 0,
      referrals: (data?.referrals_count as number) ?? 0,
      level: (data?.builder_level as number) ?? 1,
    };
  });

// ─────────────────────────────────────────────────────────────────────────
// 5. Per-mood breakdown — shares, conversions, XP earned
// ─────────────────────────────────────────────────────────────────────────
const MOODS: PlayerShareMood[] = ["joined", "squad_needed", "last_spots", "live", "mvp_completed"];

export const getPlayerShareBreakdown = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => d ?? {})
  .handler(async ({ context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const [sharesRes, refsRes] = await Promise.all([
      supabase.from("player_shares").select("id, mood").eq("sharer_user_id", userId),
      supabase
        .from("share_referral_joins")
        .select("share_id, player_shares!inner(mood)")
        .eq("sharer_user_id", userId),
    ]);
    if (sharesRes.error) throwFriendlyDataError("player_shares", sharesRes.error);
    if (refsRes.error) throwFriendlyDataError("share_referral_joins", refsRes.error);

    const byMood: Record<string, { shares: number; referrals: number; xp: number }> = {};
    for (const m of MOODS) byMood[m] = { shares: 0, referrals: 0, xp: 0 };

    for (const row of (sharesRes.data ?? []) as Array<{ mood: string }>) {
      if (byMood[row.mood]) byMood[row.mood].shares += 1;
    }
    for (const row of (refsRes.data ?? []) as Array<{
      player_shares?: { mood?: string };
    }>) {
      const m = row.player_shares?.mood;
      if (m && byMood[m]) byMood[m].referrals += 1;
    }
    // XP per mood = shares*1 + referrals*5 (matches award_xp in record_player_share + record_share_referral)
    let totalXp = 0;
    for (const m of MOODS) {
      byMood[m].xp = byMood[m].shares * 1 + byMood[m].referrals * 5;
      totalXp += byMood[m].xp;
    }
    // Community-builder bonus: +10 per builder level above 1 (every 3 referrals)
    const totalRefs = MOODS.reduce((n, m) => n + byMood[m].referrals, 0);
    const builderBonus = Math.floor(totalRefs / 3) * 10;
    return {
      byMood: MOODS.map((m) => ({ mood: m, ...byMood[m] })),
      totals: {
        shares: MOODS.reduce((n, m) => n + byMood[m].shares, 0),
        referrals: totalRefs,
        xp: totalXp + builderBonus,
        builderBonus,
      },
    };
  });

// ─────────────────────────────────────────────────────────────────────────
// 6. Activity timeline — recent shares + referrals merged
// ─────────────────────────────────────────────────────────────────────────
export const getShareActivityTimeline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => d ?? {})
  .handler(async ({ context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const [sharesRes, refsRes] = await Promise.all([
      supabase
        .from("player_shares")
        .select("id, mood, channel, created_at, session_id, sessions(title)")
        .eq("sharer_user_id", userId)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("share_referral_joins")
        .select("id, created_at, session_id, share_id, player_shares!inner(mood, sessions(title))")
        .eq("sharer_user_id", userId)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
    if (sharesRes.error) throwFriendlyDataError("player_shares", sharesRes.error);
    if (refsRes.error) throwFriendlyDataError("share_referral_joins", refsRes.error);

    type Item = {
      kind: "share" | "referral";
      id: string;
      mood: string;
      createdAt: string;
      channel?: string;
      sessionId: string;
      sessionTitle: string;
    };
    const items: Item[] = [];
    for (const r of (sharesRes.data ?? []) as Array<any>) {
      items.push({
        kind: "share",
        id: r.id,
        mood: r.mood,
        channel: r.channel,
        createdAt: r.created_at,
        sessionId: r.session_id,
        sessionTitle: r.sessions?.title ?? "Session",
      });
    }
    for (const r of (refsRes.data ?? []) as Array<any>) {
      items.push({
        kind: "referral",
        id: r.id,
        mood: r.player_shares?.mood ?? "joined",
        createdAt: r.created_at,
        sessionId: r.session_id,
        sessionTitle: r.player_shares?.sessions?.title ?? "Session",
      });
    }
    items.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
    return { items: items.slice(0, 25) };
  });

// ─────────────────────────────────────────────────────────────────────────
// 7. Latest referral link — for one-tap copy on profile
// ─────────────────────────────────────────────────────────────────────────
/**
 * The Community Builder invite link.
 *
 * Follows the session the user is actually in — soonest hosted, else soonest
 * joined — and only falls back to their last share when nothing is upcoming.
 * See src/lib/referral-link-target.ts for why, and for the selection rule.
 */
export const getLatestReferralLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => d ?? {})
  .handler(async ({ context }): Promise<ReferralTarget> => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const nowIso = new Date().toISOString();
    const upcoming = (q: any) =>
      q.neq("status", "cancelled").gte("start_at", nowIso).order("start_at", { ascending: true });

    const [hostedRes, joinedIdsRes, latestShareRes] = await Promise.all([
      upcoming(
        supabase.from("sessions").select("id, slug, title, start_at").eq("host_id", userId),
      ).limit(1),
      supabase
        .from("session_participants")
        .select("session_id")
        .eq("user_id", userId)
        .in("status", ["joined", "attended"])
        .limit(200),
      supabase
        .from("player_shares")
        .select("token, session_id, mood, created_at, sessions(slug, title)")
        .eq("sharer_user_id", userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (latestShareRes.error) throwFriendlyDataError("player_shares", latestShareRes.error);

    const joinedIds = (joinedIdsRes.data ?? []).map((r: any) => r.session_id).filter(Boolean);
    let joinedRow: any = null;
    if (joinedIds.length) {
      const { data } = await upcoming(
        supabase.from("sessions").select("id, slug, title, start_at").in("id", joinedIds),
      ).limit(1);
      joinedRow = Array.isArray(data) ? (data[0] ?? null) : data;
    }

    const hostedRow = Array.isArray(hostedRes.data) ? (hostedRes.data[0] ?? null) : hostedRes.data;
    const toUpcoming = (r: any) =>
      r ? { sessionId: r.id, slug: r.slug ?? null, title: r.title ?? null, startAt: r.start_at ?? null } : null;

    // Whether the user has already shared whichever upcoming session wins —
    // the token only exists if they have. We never create one here: recording
    // a share awards XP, and inventing that would fabricate activity.
    const candidateIds = [hostedRow?.id, joinedRow?.id].filter(Boolean);
    const tokenBySession = new Map<string, string>();
    if (candidateIds.length) {
      const { data: shares } = await supabase
        .from("player_shares")
        .select("token, session_id, created_at")
        .eq("sharer_user_id", userId)
        .in("session_id", candidateIds)
        .order("created_at", { ascending: false });
      for (const row of shares ?? []) {
        if (!tokenBySession.has(row.session_id)) tokenBySession.set(row.session_id, row.token);
      }
    }

    const ls = latestShareRes.data as any;
    return pickReferralTarget({
      hosted: toUpcoming(hostedRow),
      joined: toUpcoming(joinedRow),
      tokenForUpcoming: (id) => tokenBySession.get(id) ?? null,
      latestShare: ls
        ? {
            token: ls.token,
            sessionId: ls.session_id,
            slug: ls.sessions?.slug ?? null,
            title: ls.sessions?.title ?? null,
            mood: ls.mood ?? null,
          }
        : null,
    });
  });

// ─────────────────────────────────────────────────────────────────────────
// 8. Player CARD share (profile artwork, not session) — +5 XP capped/day
//    Reuses existing `player_shared` xp reason + analytics_events.
//    Cap is enforced HERE (not in award_xp): one player_shared award per
//    UTC day for ref_type='player_card'. Fails silently.
// ─────────────────────────────────────────────────────────────────────────
const CardShareInput = z.object({
  channel: z.enum(["whatsapp", "instagram_story", "download", "system"]),
  aspect: z.enum(["square", "story"]).optional(),
});

export const recordPlayerCardShare = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => CardShareInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };

    // Analytics — log the surface tap (best-effort; never throw).
    try {
      await supabase.from("analytics_events").insert({
        user_id: userId,
        name: "player_card_share",
        props: { channel: data.channel, aspect: data.aspect ?? null },
      });
    } catch {
      /* swallow */
    }

    // Daily cap — one player_shared XP per user per UTC day for the card surface.
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    let alreadyAwarded = false;
    try {
      const { data: rows } = await supabase
        .from("xp_events")
        .select("id")
        .eq("user_id", userId)
        .eq("reason", "player_shared")
        .eq("ref_type", "player_card")
        .gte("created_at", since.toISOString())
        .limit(1);
      alreadyAwarded = Array.isArray(rows) && rows.length > 0;
    } catch {
      alreadyAwarded = true; /* fail closed — don't double-grant */
    }

    if (alreadyAwarded) return { awarded: false, amount: 0, reason: "daily_cap" };

    try {
      const { error } = await supabase.rpc("award_xp", {
        _user_id: userId,
        _amount: 5,
        _reason: "player_shared",
        _ref_type: "player_card",
        _ref_id: null,
        _meta: { channel: data.channel, aspect: data.aspect ?? null },
      });
      if (error) return { awarded: false, amount: 0, reason: "award_failed" };
    } catch {
      return { awarded: false, amount: 0, reason: "award_failed" };
    }

    return { awarded: true, amount: 5 };
  });

// ─────────────────────────────────────────────────────────────────────────
// 9. Card referral — credit the sharer +50 on first sign-up via /u/{handle}
//    Reuses the share_referral_join enum; guarded server-side against
//    self-referral and duplicate credit. Fails silently.
// ─────────────────────────────────────────────────────────────────────────
export const recordCardReferral = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ sharerHandle: z.string().min(1).max(64) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context as { supabase: any };
    const { data: res, error } = await supabase.rpc("record_card_referral", {
      _sharer_handle: data.sharerHandle,
    });
    if (error) return { ok: false, reason: error.message };
    return res as {
      ok: boolean;
      recorded?: boolean;
      self?: boolean;
      reason?: string;
    };
  });

// ─────────────────────────────────────────────────────────────────────────
// 10. Lifetime card-referral count — surfaced as a "Referrals" stat on
//     the profile / share sheet. Returns 0 on any failure (fail-silent).
// ─────────────────────────────────────────────────────────────────────────
export const getCardReferralCount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid().optional() }).parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const target = data.userId ?? userId;
    try {
      const { data: count, error } = await supabase.rpc("get_card_referral_count", {
        _user_id: target,
      });
      if (error) return { count: 0 };
      return { count: Number(count ?? 0) };
    } catch {
      return { count: 0 };
    }
  });

// ─────────────────────────────────────────────────────────────────────────
// 11. Top community builders — lifetime or this-month card referrals.
//     Backed by get_top_card_referrers RPC. Public, read-only.
// ─────────────────────────────────────────────────────────────────────────
export const getTopCardReferrers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        window: z.enum(["month", "all"]).optional().default("all"),
        limit: z.number().int().min(1).max(50).optional().default(10),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as { supabase: any };
    try {
      const { data: rows, error } = await supabase.rpc("get_top_card_referrers", {
        _window: data.window,
        _limit: data.limit,
      });
      if (error) return { entries: [] as Array<any> };
      return {
        entries: (rows ?? []).map((r: any) => ({
          userId: r.user_id as string,
          username: r.username as string,
          displayName: (r.display_name as string) ?? r.username,
          avatarUrl: (r.avatar_url as string) ?? null,
          referrals: Number(r.referrals ?? 0),
          rank: Number(r.rank ?? 0),
        })),
      };
    } catch {
      return { entries: [] };
    }
  });
