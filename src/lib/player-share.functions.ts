import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * PLAYER SHARE — separate from the host share system.
 * Provides:
 *  - recordPlayerShare     → DB row + unique referral token (1 XP)
 *  - recordShareReferral   → credit a sharer when someone joins via their token (5 XP)
 *  - generatePlayerShareCaption → AI caption with template-pool fallback
 *  - getCommunityBuilderStats   → shares / referrals / level for the current user
 */

export type PlayerShareMood =
  | "joined"
  | "squad_needed"
  | "last_spots"
  | "live"
  | "mvp_completed";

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

// ─────────────────────────────────────────────────────────────────────────
// 1. AI caption (hybrid — Lovable AI with template fallback)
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
});

export const generatePlayerShareCaption = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => CaptionInput.parse(d))
  .handler(async ({ data }) => {
    const seed = `${data.sessionId}:${data.mood}`;
    const template = fallbackCaption(data.mood, seed);

    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) {
      return { line: template, source: "template" as const };
    }

    const moodIntent: Record<PlayerShareMood, string> = {
      joined: "the player just joined; tone = identity + brotherhood pride",
      squad_needed: "session is low on players; tone = recruitment energy, call brothers",
      last_spots: "very few spots remain; tone = urgency, premium FOMO",
      live: "session is live right now; tone = action, on-the-pitch energy",
      mvp_completed: "session ended; tone = quiet prestige + gratitude",
    };

    const prompt = `You write ONE short line (max 7 words) for ILWIR — a premium Muslim athlete movement.
Identity: elite, brotherhood, workrate, calm power. No clichés. No hashtags. No emojis. No quotes. No period.
Mood: ${moodIntent[data.mood]}
Sport: ${data.sport ?? "sport"} | Title: ${data.title ?? "session"} | Spots left: ${data.spotsLeft ?? "?"} of ${data.capacity ?? "?"}
Player: ${data.playerName ?? "player"} | Host: ${data.hostName ?? "host"}
Return ONLY the line, nothing else.`;

    try {
      const r = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          messages: [
            { role: "system", content: "Return only the requested short line. No prose, no formatting." },
            { role: "user", content: prompt },
          ],
        }),
      });
      if (!r.ok) return { line: template, source: "template" as const };
      const j = await r.json();
      const raw: string = j?.choices?.[0]?.message?.content ?? "";
      const line = raw
        .replace(/^["'`\s]+|["'`\s.!?]+$/g, "")
        .replace(/\s+/g, " ")
        .slice(0, 80)
        .trim();
      if (!line || line.split(" ").length > 10) {
        return { line: template, source: "template" as const };
      }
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
  .inputValidator((d: unknown) =>
    z.object({ token: z.string().min(8).max(64) }).parse(d),
  )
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
  .handler(async ({ context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data, error } = await supabase
      .from("community_builder_stats")
      .select("shares_count, referrals_count, builder_level")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      return { shares: 0, referrals: 0, level: 1 };
    }
    return {
      shares: (data?.shares_count as number) ?? 0,
      referrals: (data?.referrals_count as number) ?? 0,
      level: (data?.builder_level as number) ?? 1,
    };
  });
