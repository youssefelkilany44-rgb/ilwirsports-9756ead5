import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, supabaseServiceRole, jsonResult, errorResult } from "./_admin";
import { ILWIR_PILLARS } from "@/lib/ilwir-store-brand";

export default defineTool({
  name: "ilwir_generate_product_page_draft",
  title: "ILWIR: generate product page draft",
  description:
    "Admin-only. Draft hero/benefits/story/FAQ/SEO from real product data. Draft only — never saved.",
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
      const { data: p, error } = await sb
        .from("products")
        .select("*")
        .eq("id", product_id)
        .maybeSingle();
      if (error) return errorResult("Could not load product", "read_failed");
      if (!p) return errorResult("Product not found", "not_found");
      const prod: any = p;
      const meta = prod.metadata ?? {};
      const title = prod.title ?? "Untitled";
      const t = tone ?? "premium";
      const tonePrefix =
        t === "energetic"
          ? "Move faster."
          : t === "minimal"
            ? "Built for what matters."
            : "Engineered for the arena.";
      const draft = {
        is_draft: true,
        source: { product_id, updated_at: prod.updated_at ?? null },
        hero: {
          headline: `${tonePrefix} ${title}.`,
          sub: meta.subtitle ?? meta.short_description ?? null,
        },
        benefits: Array.isArray(meta.benefits) ? meta.benefits.slice(0, 5) : [],
        story: prod.description ?? null,
        material_fit_care: {
          material: meta.material ?? null,
          fit: meta.fit ?? null,
          care: meta.care ?? null,
        },
        pillars:
          Array.isArray(prod.pillars) && prod.pillars.length > 0 ? prod.pillars : ILWIR_PILLARS,
        faq: Array.isArray(prod.faq) ? prod.faq : [],
        seo: {
          title: String(meta.seo_title ?? title).slice(0, 60),
          meta: String(meta.seo_description ?? meta.short_description ?? title).slice(0, 155),
        },
        og: {
          title: String(title).slice(0, 60),
          description: String(meta.short_description ?? title).slice(0, 155),
        },
        image_alt: title,
        warnings: [
          !prod.description
            ? "No product description on record — story left null (do not fabricate)."
            : null,
          !Array.isArray(prod.faq) || prod.faq.length === 0
            ? "FAQ empty — do NOT emit FAQPage JSON-LD until authored."
            : null,
        ].filter(Boolean),
      };
      return jsonResult(draft, "draft");
    } catch {
      return errorResult("Could not draft product page", "draft_failed");
    }
  },
});
