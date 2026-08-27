/**
 * AI-assisted article draft generation. Admin-only.
 *
 * Calls Lovable AI Gateway (OpenAI-compatible chat completions) with a
 * structured JSON output. Pulls minimal grounding context from the DB
 * (top clubs + recent sessions for the chosen sport/city) so drafts
 * reference real ILWIR entities and seed internal links.
 *
 * Phase A of the ILWIR Content Engine. Image generation and seeding
 * are wired in later phases (B, D).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { SPORTS, COUNTRIES } from "@/lib/seo-taxonomy";
import { coerceArticleDraft } from "@/lib/article-draft-coercion";

async function assertAdmin(userId: string) {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  if (!(data ?? []).some((r: any) => r.role === "admin")) throw new Error("Admin access required");
}

const Input = z.object({
  sport_slug: z.string().min(1),
  country_code: z.string().min(1),
  city: z.string().min(1).max(120),
  angle: z.string().max(200).optional(),
});

const Output = z.object({
  title: z.string().min(1).max(120),
  slug: z
    .string()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9-]+$/),
  excerpt: z.string().max(280),
  seo_title: z.string().max(60),
  meta_description: z.string().max(160),
  body_md: z.string().min(200),
  faq: z
    .array(z.object({ q: z.string().min(1).max(200), a: z.string().min(1).max(800) }))
    .min(3)
    .max(6),
});

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export const generateArticleDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => Input.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).userId);
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("Missing LOVABLE_API_KEY");

    const sport = SPORTS.find((s) => s.slug === data.sport_slug);
    const country = COUNTRIES.find((c) => c.code === data.country_code);
    if (!sport) throw new Error(`Unknown sport: ${data.sport_slug}`);
    if (!country) throw new Error(`Unknown country: ${data.country_code}`);

    // Grounding context from DB
    const [clubs, sessions] = await Promise.all([
      supabaseAdmin
        .from("clubs")
        .select("name, slug, city")
        .ilike("city", `%${data.city}%`)
        .limit(5),
      supabaseAdmin
        .from("sessions")
        .select("title, city")
        .ilike("city", `%${data.city}%`)
        .order("created_at", { ascending: false })
        .limit(5),
    ]);

    const clubList =
      (clubs.data ?? []).map((c: any) => `- ${c.name} (/clubs/${c.slug})`).join("\n") ||
      "(no clubs yet)";
    const sessionList =
      (sessions.data ?? []).map((s: any) => `- ${s.title}`).join("\n") || "(no recent sessions)";

    const system =
      `You are ILWIR Editorial — a sports lifestyle publisher covering brotherhood, community, and faith-aligned athletes. ` +
      `Write SEO-grade English articles. Voice: premium, motivating, never spammy. ` +
      `Use markdown headings (##, ###), short paragraphs, and 1-2 internal links to ILWIR URLs given in the prompt. ` +
      `Output STRICT JSON only — no prose, no code fences.`;

    const user = [
      `Generate an SEO article for ILWIR Sports.`,
      `Sport: ${sport.name} (slug: ${sport.slug})`,
      `City: ${data.city}`,
      `Country: ${country.name} (${country.code})`,
      data.angle ? `Angle: ${data.angle}` : "",
      ``,
      `Real ILWIR clubs in or near this city:`,
      clubList,
      ``,
      `Recent ${sport.name} sessions in this city:`,
      sessionList,
      ``,
      `Return JSON matching this TypeScript type:`,
      `{`,
      `  title: string;             // 60-90 chars, includes sport + city`,
      `  slug: string;              // url-safe, lowercase, dashes only, ≤80 chars`,
      `  excerpt: string;           // ≤240 chars`,
      `  seo_title: string;         // ≤60 chars`,
      `  meta_description: string;  // ≤155 chars`,
      `  body_md: string;           // 600-1200 words, markdown, ≥3 ## sections, link to /${sport.slug}-${slugify(data.city)} and /country/${country.code}`,
      `  faq: { q: string; a: string }[]; // 4-6 entries, real questions a player would ask`,
      `}`,
    ]
      .filter(Boolean)
      .join("\n");

    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        // Cost guard: long-form article body — generous on purpose. Unbounded output was the default
        // on every AI call in the app, so a runaway generation billed
        // for tokens nobody reads.
        max_tokens: 8000,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        response_format: { type: "json_object" },
        temperature: 0.7,
      }),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      if (res.status === 429) throw new Error("AI rate limit — try again in a moment");
      if (res.status === 402) throw new Error("AI credits exhausted — top up workspace credits");
      throw new Error(`AI gateway error ${res.status}: ${txt.slice(0, 200)}`);
    }
    const json = await res.json();
    const raw = json?.choices?.[0]?.message?.content;
    if (!raw) throw new Error("AI returned empty response");

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error("AI returned non-JSON content");
    }

    // Repair recoverable model output (length overruns, a headline written
    // where a slug belongs) before validating. A meta description five
    // characters over budget used to discard the whole article and surface
    // as `ai_error` in the Article Clusters batch.
    const draft = Output.parse(coerceArticleDraft(parsed));

    // Defense: ensure slug uniqueness suffix
    let slug = draft.slug || slugify(draft.title);
    const { data: existing } = await supabaseAdmin
      .from("articles")
      .select("slug")
      .eq("slug", slug)
      .maybeSingle();
    if (existing) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;

    return {
      ...draft,
      slug,
      sport_slug: sport.slug,
      country_code: country.code,
      city: data.city,
      author_name: "ILWIR Editorial",
      status: "draft" as const,
    };
  });
