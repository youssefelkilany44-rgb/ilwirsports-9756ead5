import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, supabaseServiceRole, jsonResult, errorResult } from "./_admin";
import { factualProductBenefits, authoredProductPillars, purchaseJourney, PRODUCT_MEDIA_GUIDANCE } from "@/lib/store/merchandising-presentation";

export default defineTool({
  name: "ilwir_generate_product_page_draft",
  title: "ILWIR: generate product page draft",
  description:
    "Admin-only. Draft product-kind-aware hero, benefits, story, pillars, purchase journey, FAQ, SEO and media instructions from real product data. Use the 1600x2000 4:5 image master and authored facts only. Draft only — never saved.",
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
      const isPhysical = prod.product_kind === "physical" || prod.product_kind == null;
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
          headline: isPhysical ? `${tonePrefix} ${title}.` : title,
          sub: meta.subtitle ?? meta.short_description ?? null,
        },
        benefits: factualProductBenefits({ ...prod, metadata: meta }),
        product_kind: prod.product_kind ?? null,
        billing_model: prod.billing_model ?? null,
        purchase_journey: purchaseJourney(prod, prod.requires_package === true),
        media_guidance: PRODUCT_MEDIA_GUIDANCE,
        editable_sections: { benefits: "metadata.benefits", pillars: "pillars (iman, leadership, workrate, ikhlas, respect)", details: "description", custom_sections: "save_product_draft.page_sections then publish_product_page (stored as metadata.pdp_sections_v1)", faq: "faq" },
        story: prod.description ?? null,
        material_fit_care: isPhysical ? {
          material: meta.material ?? null,
          fit: meta.fit ?? null,
          care: meta.care ?? null,
        } : null,
        pillars: authoredProductPillars(prod.pillars),
        faq: Array.isArray(prod.faq) ? prod.faq : [],
        seo: {
          title: String(meta.seo_title ?? title).slice(0, 60),
          meta: String(meta.seo_description ?? meta.short_description ?? title).slice(0, 155),
        },
        og: {
          title: String(title).slice(0, 60),
          description: String(meta.short_description ?? title).slice(0, 155),
        },
        image_alt: null,
        image_alt_guidance: "Inspect each actual frame and supply its own descriptive alt; do not invent visual facts.",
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
