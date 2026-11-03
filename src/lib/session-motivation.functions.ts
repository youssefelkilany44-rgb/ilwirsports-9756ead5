import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SAFE_SESSION_MOTIVATIONS, selectSessionMotivation } from "@/lib/session-motivation-labels";

/**
 * Curated motivational labels for session cards / hero. The AI may select
 * from the same safe list, but cannot invent facts about a session or host.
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

function fallbackLabel(id: string) {
  return selectSessionMotivation(id, null);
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

For each session below, choose ONE exact label from this approved list: ${JSON.stringify(SAFE_SESSION_MOTIVATIONS)}.
Do not invent a new label or make claims about the host, players, payment, or availability.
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
          out[s.id] = selectSessionMotivation(s.id, v);
        }
        return { labels: out };
      } catch {
        return fallbackResult();
      }
    } catch {
      return fallbackResult();
    }
  });
