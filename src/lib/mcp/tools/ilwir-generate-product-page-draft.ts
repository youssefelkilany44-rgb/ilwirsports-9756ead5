import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, supabaseServiceRole, jsonResult, errorResult } from "./_admin";

/**
 * Deterministic product-page draft. Uses ONLY real product fields to avoid
 * fabricated claims. All output is marked as a draft — never saved by this tool.
 */
export default defineTool({
  name: "ilwir_generate_product_page_draft",
  title: "ILWIR: generate product page draft",
  description: "Admin-only. Draft hero/benefits/story/FAQ/SEO from real product data. Draft only — never saved.",
  inputSchema: {
    product_id: z.string().uuid(),
    tone: z.enum(["premium", "minimal", "energetic"]).optional(),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id, tone }, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      const sb = supabaseServiceRole();
      const { data: p, error } = await sb.from("products").select("*").eq("id", product_id).maybeSingle();
      if (error || !p) return errorResult("Product not found", "not_found");
      const prod: any = p;
      const title = prod.title ?? "Untitled";
      const t = tone ?? "premium";
      const tonePrefix = t === "energetic" ? "Move faster." : t === "minimal" ? "Built for what matters." : "Engineered for the arena.";
      const draft = {
        is_draft: true,
        source: { product_id, updated_at: prod.updated_at ?? null },
        hero: { headline: `${tonePrefix} ${title}.`, sub: prod.subtitle ?? prod.short_description ?? null },
        benefits: (prod.benefits ?? prod.features ?? []).slice(0, 5),
        story: prod.description ?? null,
        material_fit_care: {
          material: prod.material ?? null,
          fit: prod.fit ?? null,
          care: prod.care ?? null,
        },
        pillars: [
          "Sports",
          "Brotherhood",
          "Community",
          "Deen",
          "Identity",
        ],
        faq: Array.isArray(prod.faq) ? prod.faq : [],
        seo: {
          title: (prod.seo_title ?? title).slice(0, 60),
          meta: (prod.seo_description ?? prod.short_description ?? title).slice(0, 155),
        },
        og: {
          title: title.slice(0, 60),
          description: (prod.short_description ?? title).slice(0, 155),
        },
        image_alt: title,
        warnings: [
          !prod.description ? "No product description on record — story left null (do not fabricate)." : null,
          !Array.isArray(prod.faq) || prod.faq.length === 0 ? "FAQ empty — do NOT emit FAQPage JSON-LD until authored." : null,
        ].filter(Boolean),
      };
      return jsonResult(draft, "draft");
    } catch {
      return errorResult("Could not draft product page", "draft_failed");
    }
  },
});
