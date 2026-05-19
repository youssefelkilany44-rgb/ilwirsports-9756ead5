/**
 * AI-generated luxury Player Card insights — archetype + bullet insights.
 * Uses Lovable AI Gateway, falls back to deterministic copy when offline.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const ENERGY = new Set(["casual", "balanced", "competitive"]);

type Insight = { icon: "calendar" | "map" | "bolt" | "trophy" | "shield"; text: string };
type Output = {
  archetype: string;
  tagline: string;
  insights: Insight[];
  source: "ai" | "fallback";
};

const ARCHETYPES = [
  "The Silent Finisher",
  "The Court Commander",
  "Weekend Warrior",
  "Midnight Runner",
  "Calm Playmaker",
  "Iron Defender",
  "Sunrise Athlete",
];

function pick<T>(arr: T[], seed: number): T {
  return arr[((seed % arr.length) + arr.length) % arr.length] as T;
}

function fallback(ctx: {
  topSport?: string;
  bands: string[];
  energy: string;
  attended: number;
  hosted: number;
  position?: string | null;
  level: number;
}): Output {
  const seed = (ctx.topSport?.length ?? 4) + ctx.bands.length * 3 + (ctx.level || 1);
  let arche = pick(ARCHETYPES, seed);
  if (ctx.bands.includes("late_night")) arche = "Midnight Runner";
  else if (ctx.bands.includes("morning")) arche = "Sunrise Athlete";
  else if (ctx.position === "GK" || ctx.position === "DF") arche = "Iron Defender";
  else if (ctx.energy === "competitive") arche = "The Court Commander";
  const insights: Insight[] = [
    { icon: "calendar", text: `Plays best in the ${ctx.bands[0]?.replace("_", " ") ?? "evening"}.` },
    { icon: "bolt", text: `Prefers ${ctx.energy} ${ctx.topSport ?? "sessions"}.` },
    { icon: "trophy", text: `${ctx.attended} attended · ${ctx.hosted} hosted so far.` },
  ];
  return {
    archetype: arche,
    tagline: "Workrate over hype. Consistency over ego.",
    insights,
    source: "fallback",
  };
}

export const getPlayerInsights = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const [prefsRes, partsRes, xpRes, ppRes] = await Promise.all([
      supabase
        .from("user_sport_prefs")
        .select(
          "favorite_sport_ids,skill_level,preferred_distance_km,preferred_time_bands,session_energy,preferred_position",
        )
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("session_participants")
        .select("status, session:session_id(sports(name))")
        .eq("user_id", userId)
        .limit(80),
      supabase
        .from("xp_events")
        .select("amount,reason,created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(120),
      supabase.from("profiles_private").select("preferred_city").eq("id", userId).maybeSingle(),
    ]);

    const prefs = prefsRes.data ?? {};
    const tally = new Map<string, number>();
    let attended = 0;
    for (const r of (partsRes.data ?? []) as any[]) {
      const n = r?.session?.sports?.name;
      if (n) tally.set(n, (tally.get(n) ?? 0) + 1);
      if (r.status === "attended") attended++;
    }
    let hosted = 0;
    let xp = 0;
    for (const e of (xpRes.data ?? []) as any[]) {
      xp += e.amount ?? 0;
      if (e.reason === "session_hosted") hosted++;
    }
    const topSport = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const bands: string[] = Array.isArray(prefs.preferred_time_bands) ? prefs.preferred_time_bands : [];
    const energy: string = ENERGY.has(prefs.session_energy) ? prefs.session_energy : "balanced";
    const level = Math.max(1, Math.floor(Math.sqrt(xp / 100)) + 1);

    const baseCtx = {
      topSport,
      bands,
      energy,
      attended,
      hosted,
      position: prefs.preferred_position,
      level,
    };

    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) return fallback(baseCtx);

    const prompt = `You are the ILWIR Sports identity engine. Tone: sporty, professional, encouraging — like an elite coach. No emojis, no hype words ("amazing", "awesome"). Output STRICT JSON:
{"archetype":"<2-3 word luxury player title>","tagline":"<one cinematic line, max 12 words>","insights":[{"icon":"calendar|map|bolt|trophy|shield","text":"<max 14 words; reference a real strength or growth area>"},{"icon":"...","text":"..."},{"icon":"...","text":"..."}]}

Athlete context:
- Top sport: ${topSport ?? "unknown"}
- Time bands: ${bands.join(", ") || "evening"}
- Energy preference: ${energy}
- Travel radius: ${prefs.preferred_distance_km ?? 10}km
- Skill: ${prefs.skill_level ?? "any"}
- Position: ${prefs.preferred_position ?? "Any"}
- Sessions attended: ${attended} · hosted: ${hosted}
- City: ${ppRes.data?.preferred_city ?? "unknown"}

Examples of tone: "Excellent consistency during late-night city sessions." / "Hosting more sessions will unlock leadership growth." / "Sharpen punctuality to convert attendance into discipline."

Rules: archetype must feel collectible (examples: "The Silent Finisher", "Midnight Runner", "Calm Playmaker", "Court Commander", "Iron Defender"). JSON only, no markdown.`;

    try {
      const r = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "google/gemini-3-flash-preview",
          messages: [
            { role: "system", content: "Reply with ONLY valid minified JSON. No prose, no markdown." },
            { role: "user", content: prompt },
          ],
        }),
      });
      if (!r.ok) return fallback(baseCtx);
      const j: any = await r.json();
      const raw: string = j?.choices?.[0]?.message?.content ?? "";
      const cleaned = raw
        .replace(/^```(?:json)?/i, "")
        .replace(/```$/i, "")
        .trim();
      const parsed = JSON.parse(cleaned);
      const insights: Insight[] = Array.isArray(parsed.insights)
        ? parsed.insights
            .slice(0, 3)
            .map((x: any): Insight => ({
              icon: ["calendar", "map", "bolt", "trophy", "shield"].includes(x?.icon) ? x.icon : "bolt",
              text: String(x?.text ?? "").slice(0, 120),
            }))
            .filter((x: Insight) => x.text)
        : [];
      if (!insights.length) return fallback(baseCtx);
      return {
        archetype: String(parsed.archetype ?? "").slice(0, 40) || fallback(baseCtx).archetype,
        tagline: String(parsed.tagline ?? "").slice(0, 120) || fallback(baseCtx).tagline,
        insights,
        source: "ai" as const,
      };
    } catch {
      return fallback(baseCtx);
    }
  });
