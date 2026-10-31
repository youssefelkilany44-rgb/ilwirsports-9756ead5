import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";

/**
 * Advanced product creation. It deliberately creates a DRAFT through the one
 * product authority; publishing stays with the existing confirmation tool.
 * No price, stock, image or identifier is invented.
 */
export default defineTool({
  name: "admin_create_advanced_product",
  title: "Admin: create advanced product",
  description:
    "Staff only. Creates an inactive product draft with optional compare-at price, tier restriction and one real stock variant. Never publishes; use store_publish_product_with_confirmation after review. If is_published=true, the draft is still created and the response explains the required publish step.",
  inputSchema: {
    title: z.string().trim().min(1).max(150),
    slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120).optional(),
    product_type: z.enum(["physical", "digital", "free"]).default("physical"),
    price_cents: z.number().int().min(0),
    compare_at_price_cents: z.number().int().min(0).optional(),
    inventory_count: z.number().int().min(0).optional(),
    tier_restriction: z.enum(["none", "plus_only", "pro_only", "elite_only"]).default("none"),
    digital_download_url: z.string().url().max(2048).optional(),
    is_published: z.boolean().default(false),
    description: z.string().max(5000).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const kind =
      input.product_type === "digital"
        ? "digital_download"
        : input.product_type === "free"
          ? "physical"
          : "physical";
    const { createProductDraft, setVariants } = await import("@/lib/store/product-authority.server");
    try {
      const row = (await createProductDraft(
        {
          title: input.title,
          slug: input.slug,
          description: input.description,
          price_cents: input.price_cents,
          compare_at_price_cents: input.compare_at_price_cents,
          currency: "MYR",
          product_kind: kind,
          billing_model: input.product_type === "free" ? "free" : "one_time",
          metadata: {
            tier_restriction: input.tier_restriction,
            ...(input.digital_download_url ? { digital_download_url: input.digital_download_url } : {}),
          },
        },
        { supabase: supabaseServiceRole() as never, userId: guard.userId },
      )) as any;
      if (input.inventory_count != null) {
        await setVariants(
          {
            productId: row.id,
            variants: [{ stock: input.inventory_count, price_cents: input.price_cents }],
          },
          { supabase: supabaseServiceRole() as never, userId: guard.userId },
        );
      }
      return jsonResult(
        {
          product_id: row.id,
          slug: row.slug,
          status: "draft",
          is_active: false,
          requires_publish_confirmation: input.is_published,
          next: input.is_published
            ? "Review the draft, then call store_publish_product_with_confirmation."
            : "Review the draft before publishing.",
        },
        "advanced_product",
      );
    } catch (error) {
      return errorResult(
        `admin_create_advanced_product: ${error instanceof Error ? error.message : "could not create product"} — retry once or fix the input.`,
        "product_create_failed",
      );
    }
  },
});
