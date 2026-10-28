import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { storeBulkUpdateProducts, storeToolResult } from "@/lib/store-order-ops.server";

export default defineTool({
  name: "store_bulk_update_products",
  title: "Store: bulk edit products",
  description:
    "Staff only. Applies one change to up to 50 products through the product authority: publish/unpublish (active), price, compare-at price, or add tags (SEO keywords). Every product is checked first — live products must keep full catalog truth, publishing needs complete readiness, and compare-at must stay above price; failing products are skipped with reasons. Call once to preview the plan and its plan_hash, then call again with confirm=true and that exact plan_hash. A product that changed in between is refused as stale_preview and nothing is written; a retry of a plan already applied reports already_applied. Never invent prices.",
  inputSchema: {
    product_ids: z.array(z.string().uuid()).min(1).max(50),
    set: z
      .object({
        active: z.boolean().optional(),
        price_cents: z.number().int().min(0).optional(),
        compare_at_cents: z.number().int().min(0).nullable().optional(),
        tags_add: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
      })
      .strict()
      .refine((s) => Object.keys(s).length > 0, "set must not be empty"),
    dry_run: z.boolean().default(false),
    confirm: z.boolean().default(false),
    plan_hash: z.string().length(64).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => storeToolResult(await storeBulkUpdateProducts(ctx, input), "bulk_update"),
});
