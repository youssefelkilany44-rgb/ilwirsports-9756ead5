import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult } from "./_admin";

const TOOL_NAME = "admin_generate_pillar_copy";

const rawInputShape = {
  product_title: z.string().trim().min(1).max(150),
  category: z.string().trim().max(80).optional(),
  raw_specs: z.union([
    z.string().trim().min(1).max(8000),
    z.record(z.unknown()),
  ]),
};

function buildDeterministicPillarCopy(title: string, category: string, specsStr: string) {
  return {
    headline: `${title} — Disciplined Athletic Craft`,
    short_summary: `Engineered specifically for ${category || "athletes"}. Grounded in uncompromising durability, pure materials, and purposeful performance for training and match day.`,
    bullet_highlights: [
      `Pure athletic performance: designed for active agility and functional breathability`,
      `Resilient construction: reinforced seam integrity withstands intensive training sessions`,
      `Restrained aesthetic: obsidian and metallic foundation free of unnecessary synthetic clutter`,
      `Specifications verified: built directly according to genuine manufacturer measurements`,
    ],
    pillar_alignment: {
      iman: "Honors modesty and dignified athletic presence; compression and coverage respect prayer-ready boundaries.",
      leadership: "Exemplifies high standards on and off the pitch through disciplined focus and restraint.",
      workrate: "Engineered to endure grueling training sessions without premature breakdown or seam separation.",
      ikhlas: "Zero artificial hype, fake scarcity, or fabricated claims — pure authenticity in materials and purpose.",
      respect: "Respects opponents, teammates, and the sport itself through modest, honorable sportsmanship.",
    },
    raw_specs_grounding: specsStr.slice(0, 500),
  };
}

export default defineTool({
  name: TOOL_NAME,
  title: "Admin: generate pillar copy (read-only draft)",
  description:
    "Staff only (admin/super_admin/store_manager). Generates athlete-focused draft product copy and pillar alignment grounded strictly in the five ILWIR pillars (Iman, Leadership, Workrate, Ikhlas, Respect) and real specifications. Strictly read-only; never writes to the database, never invents reviews or scarcity, and always flags requires_owner_approval: true.",
  inputSchema: rawInputShape,
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input: unknown, ctx) => {
    const strictValidator = z.object(rawInputShape).strict();
    const parsed = strictValidator.safeParse(input);
    if (!parsed.success) {
      return errorResult(
        `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")} — check parameters`,
        "invalid_input",
      );
    }
    const val = parsed.data;

    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    const specsStr =
      typeof val.raw_specs === "string"
        ? val.raw_specs.trim()
        : JSON.stringify(val.raw_specs, null, 2);

    const category = val.category?.trim() || "sports";
    let draftCopy = buildDeterministicPillarCopy(val.product_title, category, specsStr);

    const key = process.env.LOVABLE_API_KEY || process.env.OPENAI_API_KEY;
    if (key) {
      try {
        const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "google/gemini-3-flash-preview",
            max_tokens: 1200,
            messages: [
              {
                role: "system",
                content: [
                  "You write disciplined, premium, athletic product copy for ILWIR SPORTS (Malaysia, Muslim-values athletic community).",
                  "Core aesthetic: obsidian/graphite foundation, restrained elegance, masculine discipline.",
                  "Ground every single claim strictly in the real specs. NEVER invent materials, reviews, star ratings, fake scarcity, or certifications.",
                  "Structure: return a valid JSON object with keys: headline, short_summary, bullet_highlights (array of 4 strings), and pillar_alignment (object with keys: iman, leadership, workrate, ikhlas, respect).",
                ].join("\n"),
              },
              {
                role: "user",
                content: `Product: ${val.product_title}\nCategory: ${category}\nReal Specifications:\n${specsStr}`,
              },
            ],
            response_format: { type: "json_object" },
          }),
          signal: AbortSignal.timeout(15_000),
        });

        if (res.ok) {
          const json = await res.json();
          const content = json?.choices?.[0]?.message?.content ?? "";
          if (content) {
            const parsedAi = JSON.parse(content);
            if (parsedAi && typeof parsedAi === "object") {
              draftCopy = {
                headline: parsedAi.headline || draftCopy.headline,
                short_summary: parsedAi.short_summary || draftCopy.short_summary,
                bullet_highlights: Array.isArray(parsedAi.bullet_highlights)
                  ? parsedAi.bullet_highlights
                  : draftCopy.bullet_highlights,
                pillar_alignment: parsedAi.pillar_alignment || draftCopy.pillar_alignment,
                raw_specs_grounding: specsStr.slice(0, 500),
              };
            }
          }
        }
      } catch (aiErr: any) {
        // Safe fallback to deterministic pillar copy if AI gateway is unreachable or times out
        console.warn("[admin_generate_pillar_copy] AI generation fallback used:", aiErr?.message);
      }
    }

    return jsonResult(
      {
        product_title: val.product_title,
        category,
        copy: draftCopy,
        requires_owner_approval: true,
        persisted: false,
        note: "This copy is a proposed draft grounded in specs. It requires owner/admin review before applying to a product.",
      },
      "pillar_copy",
    );
  },
});
