import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult } from "./_admin";

const TOOL_NAME = "admin_generate_pillar_copy";

const rawInputShape = {
  product_title: z.string().trim().min(1).max(150),
  category: z.string().trim().max(80).optional(),
  raw_specs: z.union([z.string().trim().min(1).max(8000), z.record(z.unknown())]),
};

function suppliedSpecLines(specsStr: string): string[] {
  try {
    const parsed = JSON.parse(specsStr);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const entries = Object.entries(parsed as Record<string, unknown>)
        .filter(([, value]) => value !== null && value !== undefined && value !== "")
        .map(
          ([key, value]) => `${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`,
        )
        .filter((entry) => entry.length > 0);
      if (entries.length > 0) return entries.slice(0, 4).map((entry) => entry.slice(0, 180));
    }
  } catch {
    // Free-form specifications are shown as supplied, without adding claims.
  }

  return specsStr
    .split(/[\r\n;]+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 4)
    .map((line) => line.slice(0, 180));
}

function buildDeterministicPillarCopy(title: string, category: string, specsStr: string) {
  const suppliedSpecs = suppliedSpecLines(specsStr);
  return {
    headline: title,
    short_summary: `Draft for ${category || "this product"}, based only on staff-supplied details. Verify each detail before publication.`,
    bullet_highlights: suppliedSpecs.length
      ? suppliedSpecs.map((spec) => `Supplied detail to verify: ${spec}`)
      : ["No product specifications supplied. Add confirmed details before publication."],
    pillar_alignment: {
      iman: "Review modesty or faith-related wording against verified product details; no product claim is made.",
      leadership: "Use confirmed product and campaign facts; this draft does not infer a use case.",
      workrate:
        "Add performance, durability, or construction statements only when supported by supplied specifications.",
      ikhlas:
        "Keep product descriptions within the supplied details and confirm them before release.",
      respect: "Check product details and audience wording for accuracy before publication.",
    },
    raw_specs_grounding: specsStr.slice(0, 500),
  };
}

export default defineTool({
  name: TOOL_NAME,
  title: "Admin: generate pillar copy (read-only draft)",
  description:
    "Staff only (admin/super_admin/store_manager). Drafts product copy from supplied details and aligns review guidance with the five ILWIR pillars (Iman, Leadership, Workrate, Ikhlas, Respect). Strictly read-only; never writes to the database, never invents reviews or scarcity, and always flags requires_owner_approval: true.",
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
        note: "This copy is a proposed draft limited to supplied details. Verify every product claim during owner/admin review before applying it to a product.",
      },
      "pillar_copy",
    );
  },
});
