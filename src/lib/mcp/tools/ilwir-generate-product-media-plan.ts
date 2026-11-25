import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { PRODUCT_MEDIA_GUIDANCE } from "@/lib/store/merchandising-presentation";
import { buildIlwirStoreMediaPlan } from "@/lib/ilwir-store-brand";
import { requireAdmin, guardError, supabaseServiceRole, jsonResult, errorResult } from "./_admin";

export default defineTool({
  name: "ilwir_generate_product_media_plan",
  title: "ILWIR: generate product media plan",
  description:
    "Admin-only. Builds rights-aware ILWIR SPORTS image prompts and shot plans from real product data. Uses 1600x2000 4:5, whole product contained, truthful posters, readable text, no upscaling. Draft only; it never edits images or publishes products.",
  inputSchema: {
    product_id: z.string().uuid(),
    rights: z.enum(["owned", "licensed", "unknown"]).default("unknown"),
    mode: z.enum(["catalog_frame", "concept_rebrand"]).default("catalog_frame"),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id, rights, mode }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    try {
      const sb = supabaseServiceRole();
      const [{ data: product, error: productError }, { data: images, error: imagesError }] =
        await Promise.all([
          sb
            .from("products")
            .select("id, title, description, metadata, updated_at")
            .eq("id", product_id)
            .maybeSingle(),
          sb
            .from("product_images")
            .select("url, position")
            .eq("product_id", product_id)
            .order("position", { ascending: true })
            .limit(8),
        ]);
      if (productError) return errorResult("Could not load product", "read_failed");
      if (imagesError) return errorResult("Could not load product images", "read_failed");
      if (!product) return errorResult("Product not found", "not_found");
      const metadata = (product as any).metadata ?? {};
      const plan = buildIlwirStoreMediaPlan(
        {
          title: product.title,
          description: product.description,
          sourceBrand: metadata.source_brand ?? null,
          imageUrls: (images ?? []).map((image: any) => image.url).filter(Boolean),
        },
        { rights, mode },
      );
      return jsonResult(
        {
          ...plan,
          media_guidance: PRODUCT_MEDIA_GUIDANCE,
          source: { product_id, updated_at: product.updated_at ?? null },
          next_action:
            "Use one shot prompt with an image-capable model, compare against the source, then attach only an approved public image URL to the product draft.",
        },
        "media_plan",
      );
    } catch {
      return errorResult("Could not build product media plan", "media_plan_failed");
    }
  },
});
