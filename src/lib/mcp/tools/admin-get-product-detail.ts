import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, supabaseServiceRole, jsonResult, errorResult } from "./_admin";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { safeStoreToolError } from "./_safe-store-error";

export default defineTool({
  name: "admin_get_product_detail",
  title: "Admin: get product detail",
  description:
    "Staff/Admin. Public fields, variants, images, SEO/FAQ, and feed/JSON-LD readiness for one product.",
  inputSchema: { product_id: z.string().uuid() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id }, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);

    try {
      const sb = supabaseServiceRole();
      const { data: prod, error } = await sb
        .from("products")
        .select("*, product_variants(*), product_images(*)")
        .eq("id", product_id)
        .maybeSingle();
      if (error) return safeStoreToolError("admin_get_product_detail", "load the product", error, "read_failed");
      if (!prod) return errorResult("Product not found", "not_found");
      const p: any = prod;
      const stock = (p.product_variants ?? []).reduce((s: number, v: any) => s + (v.stock ?? 0), 0);
      const meta = p.metadata ?? {};
      return jsonResult(
        {
          product: p,
          readiness: {
            has_title: !!p.title,
            has_slug: !!p.slug,
            has_image: (p.product_images ?? []).length > 0,
            has_price: (p.price_cents ?? 0) > 0,
            stock_total: stock,
            in_stock: stock > 0,
            seo_title: !!meta.seo_title,
            seo_description: !!meta.seo_description,
            faq_authored: Array.isArray(p.faq) && p.faq.length > 0,
            jsonld_eligible: !!p.title && !!p.slug && (p.price_cents ?? 0) > 0,
          },
        },
        "detail",
      );
    } catch (error) {
      return safeStoreToolError("admin_get_product_detail", "load the product", error, "read_failed");
    }
  },
});
