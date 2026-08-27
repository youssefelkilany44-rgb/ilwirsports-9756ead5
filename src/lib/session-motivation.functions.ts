import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * AI-generated short motivational labels for session cards / hero.
 * Personalized using the user's sport preferences and participation history.
 *
 * Batched: pass up to 24 sessions, get back { [id]: label }.
 * Falls back to a curated static label set when AI is unavailable, so the
 * UI never shows nothing.
 */

const SessionInput = z.object({
  id: z.string(),
  title: z.string().nullable().optional(),
  sport: z.string().nullable().optional(),
  start_at: z.string().nullable().optional(),
  capacity: z.number().nullable().optional(),
  joined: z.number().nullable().optional(),
  is_host: z.boolean().nullable().optional(),
  status: z.string().nullable().optional(),
});

const FALLBACKS = [
  "Strong brotherhood energy tonight",
  "Skill match looks excellent",
  "Squad is almost complete",
  "Host's attendance trust is high",
  "Perfect rhythm to break a sweat",
  "Your weekly pace is calling",
  "Cinematic vibes — bring your A-game",
  "Reset, reconnect, rise",
];

function fallbackLabel(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h << 5) - h + id.charCodeAt(i);
  return FALLBACKS[Math.abs(h) % FALLBACKS.length];
}

export const generateSessionMotivations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { sessions: unknown }) =>
    z.object({ sessions: z.array(SessionInput).max(24) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const sessions: Array<z.infer<typeof SessionInput>> = data.sessions;
    const fallbackResult = () => ({
      labels: Object.fromEntries(sessions.map((s) => [s.id, fallbackLabel(s.id)])) as Record<
        string,
        string
      >,
    });
    try {
      const { supabase, userId } = context as { supabase: any; userId: string };
      if (sessions.length === 0) return { labels: {} as Record<string, string> };

      const apiKey = process.env.LOVABLE_API_KEY;
      if (!apiKey) {
        return {
          labels: Object.fromEntries(sessions.map((s) => [s.id, fallbackLabel(s.id)])) as Record<
            string,
            string
          >,
        };
      }

      // Pull lightweight user context: top sports + completed count.
      const [{ data: parts }, { data: prefs }] = await Promise.all([
        supabase
          .from("session_participants")
          .select("status, session:session_id(sports(name))")
          .eq("user_id", userId)
          .limit(80),
        supabase.from("profiles_private").select("location").eq("id", userId).maybeSingle(),
      ]);

      const tally = new Map<string, number>();
      let attended = 0;
      for (const r of (parts ?? []) as any[]) {
        const n = r?.session?.sports?.name;
        if (n) tally.set(n, (tally.get(n) ?? 0) + 1);
        if (r.status === "attended") attended++;
      }
      const topSports = [...tally.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([n]) => n);

      const lines = sessions
        .map(
          (s, i) =>
            `${i + 1}. id=${s.id} | sport=${s.sport ?? "?"} | title="${s.title ?? ""}" | ${s.joined ?? 0}/${s.capacity ?? 0} joined${s.is_host ? " | hosting" : ""}`,
        )
        .join("\n");

      const prompt = `You are ILWIR's premium session-card copywriter for a Muslim athlete.
User context:
- Top sports: ${topSports.join(", ") || "exploring"}
- Completed sessions: ${attended}
- Region: ${prefs?.location ?? "MY"}

For each session below, output ONE short motivational tagline (max 6 words, sporty, premium, no clichés, no emojis, no quotes, no period). Tailor to the user's history when natural.
Output STRICT JSON: { "labels": { "<id>": "<tagline>", ... } } — keys MUST match the ids exactly.

Sessions:
${lines}`;

      try {
        const r = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "google/gemini-2.5-flash",
            // Cost guard: one short label per session. Unbounded output was the default
            // on every AI call in the app, so a runaway generation billed
            // for tokens nobody reads.
            max_tokens: 400,
            messages: [
              { role: "system", content: "You return ONLY valid JSON, no prose, no code fences." },
              { role: "user", content: prompt },
            ],
          }),
        });
        if (!r.ok) {
          return {
            labels: Object.fromEntries(sessions.map((s) => [s.id, fallbackLabel(s.id)])) as Record<
              string,
              string
            >,
          };
        }
        const j = await r.json();
        const content = j?.choices?.[0]?.message?.content ?? "";
        const cleaned = content.replace(/^```json\s*|\s*```$/g, "").trim();
        const parsed = JSON.parse(cleaned);
        const out: Record<string, string> = {};
        for (const s of sessions) {
          const v = parsed?.labels?.[s.id];
          out[s.id] =
            typeof v === "string" && v.trim() ? v.trim().slice(0, 60) : fallbackLabel(s.id);
        }
        return { labels: out };
      } catch {
        return fallbackResult();
      }
    } catch {
      return fallbackResult();
    }
  });
