import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, supabaseServiceRole, jsonResult, errorResult } from "./_admin";

export default defineTool({
  name: "admin_list_products",
  title: "Admin: list products",
  description: "Admin-only. Compact product list with filters.",
  inputSchema: {
    status: z.enum(["all", "live", "draft"]).optional(),
    active: z.boolean().optional(),
    has_image: z.boolean().optional(),
    skipped_from_feed: z.boolean().optional(),
    search: z.string().max(200).optional(),
    limit: z.number().int().min(1).max(200).optional(),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      const sb = supabaseServiceRole();
      let q = sb.from("products").select("id, slug, title, is_active, is_public, price_cents, currency, hero_image_url").limit(input.limit ?? 100);
      if (input.status === "live") q = q.eq("is_active", true).eq("is_public", true);
      if (input.status === "draft") q = q.or("is_active.eq.false,is_public.eq.false");
      if (typeof input.active === "boolean") q = q.eq("is_active", input.active);
      if (input.has_image === true) q = q.not("hero_image_url", "is", null);
      if (input.has_image === false) q = q.is("hero_image_url", null);
      if (input.search) q = q.ilike("title", `%${input.search}%`);
      const { data, error } = await q;
      if (error) return errorResult("Could not list products", "list_failed");
      let rows = data ?? [];
      if (input.skipped_from_feed) {
        const { loadFeedItems } = await import("@/lib/store-feed.server");
        const feed = await loadFeedItems();
        const skippedIds = new Set((feed.skipped ?? []).map((s: any) => s.id ?? s.productId));
        rows = rows.filter((r: any) => skippedIds.has(r.id));
      }
      return jsonResult({ products: rows, count: rows.length });
    } catch {
      return errorResult("Could not list products", "list_failed");
    }
  },
});
