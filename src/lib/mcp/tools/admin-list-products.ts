import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, supabaseServiceRole, jsonResult, errorResult } from "./_admin";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { safeStoreToolError } from "./_safe-store-error";

export function feedFilterReadFailed(feed: { error?: unknown | null }): boolean {
  return Boolean(feed.error);
}

export default defineTool({
  name: "admin_list_products",
  title: "Admin: list products",
  description: "Staff/Admin. Compact product list with filters.",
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
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);

    try {
      const sb = supabaseServiceRole();
      let q = sb
        .from("products")
        .select("id, slug, title, is_active, status, price_cents, currency, product_images(id)")
        .limit(input.limit ?? 100);
      if (input.status === "live") q = q.eq("is_active", true).eq("status", "published");
      if (input.status === "draft") q = q.or("is_active.eq.false,status.neq.published");
      if (typeof input.active === "boolean") q = q.eq("is_active", input.active);
      if (input.search) q = q.ilike("title", `%${input.search}%`);
      const { data, error } = await q;
      if (error) return safeStoreToolError("admin_list_products", "list products", error, "list_failed");
      let rows = (data ?? []) as any[];
      if (typeof input.has_image === "boolean") {
        rows = rows.filter((r) => (r.product_images ?? []).length > 0 === input.has_image);
      }
      if (input.skipped_from_feed) {
        const { loadFeedItems } = await import("@/lib/store-feed.server");
        const feed = await loadFeedItems();
        if (feedFilterReadFailed(feed))
          return safeStoreToolError("admin_list_products", "load the product feed", feed.error, "feed_failed");
        const skippedIds = new Set((feed.skipped ?? []).map((s: any) => s.id ?? s.productId));
        rows = rows.filter((r) => skippedIds.has(r.id));
      }
      const compact = rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        title: r.title,
        is_active: r.is_active,
        status: r.status,
        price_cents: r.price_cents,
        currency: r.currency,
        image_count: (r.product_images ?? []).length,
      }));
      return jsonResult({ products: compact, count: compact.length });
    } catch (error) {
      return safeStoreToolError("admin_list_products", "list products", error, "list_failed");
    }
  },
});
