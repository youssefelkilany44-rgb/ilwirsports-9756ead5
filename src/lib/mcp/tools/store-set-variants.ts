import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";

export default defineTool({
  name: "store_set_variants",
  title: "Replace a product's variant set",
  description:
    "Staff only (admin/super_admin/store_manager). Replaces the variant set via the product authority (upsert by id, drop the rest). Every call is audited. Never invent variant prices or stock: they come from the admin.",

  inputSchema: {
    product_id: z.string().uuid(),
    variants: z
      .array(z.record(z.string(), z.any()))
      .min(1)
      .max(100),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ product_id, variants, trace_id }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const { setVariants } = await import("@/lib/store/product-authority.server");
    try {
      const rows = (await setVariants(
        { productId: product_id, variants: variants as Array<Record<string, unknown>> },
        { supabase: supabaseServiceRole() as never, userId: guard.userId },
      )) as unknown[];
      await logAdminMutation(supabaseServiceRole(), guard.userId, "store.product_variants_set", {
        tool: "store_set_variants",
        table: "product_variants",
        traceId: trace_id ?? null,
        rowCount: rows.length,
        extra: { product_id },
      });
      return jsonResult({ product_id, variant_count: rows.length, variants: rows }, "variants");
    } catch (e) {
      return errorResult(e instanceof Error ? e.message : "Variant update failed", "variants_failed");
    }
  },
});
