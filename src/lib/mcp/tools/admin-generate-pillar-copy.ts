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

function buildDeterministicPillarCopy(title: string, specsStr: string) {
  return {
    headline: title,
    short_summary:
      "No product-specific copy was generated. Review the supplied specifications before writing product claims.",
    bullet_highlights: [],
    pillar_alignment: {
      iman: "Use sincere, respectful language without unsupported product claims.",
      leadership: "Keep descriptions clear and grounded in supplied details.",
      workrate: "Make no performance or durability claims unless the specifications support them.",
      ikhlas: "Do not infer materials, construction, durability, or certification.",
      respect: "Do not add claims beyond the supplied information.",
    },
    raw_specs_grounding: specsStr,
  };
}

export default defineTool({
  name: TOOL_NAME,
  title: "Admin: generate pillar copy (read-only draft)",
  description:
    "Staff only (admin/super_admin/store_manager). Returns an unpersisted product-copy draft for review against the supplied specifications. If model generation is unavailable, the fallback makes no product-specific claims and retains the raw specifications. Strictly read-only; never writes to the database, never invents reviews or scarcity, and always flags requires_owner_approval: true.",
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
    let draftCopy = buildDeterministicPillarCopy(val.product_title, specsStr);
    let generationMode: "neutral_fallback" | "ai_draft" = "neutral_fallback";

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
                raw_specs_grounding: specsStr,
              };
              generationMode = "ai_draft";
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
        raw_specs: val.raw_specs,
        copy: draftCopy,
        generation_mode: generationMode,
        requires_owner_approval: true,
        persisted: false,
        note:
          generationMode === "neutral_fallback"
            ? "No model-generated product copy was available. The neutral fallback and supplied specifications are retained for owner review."
            : "This generated draft is not persisted. Verify every product-specific claim against the supplied specifications before applying it.",
      },
      "pillar_copy",
    );
  },
});
