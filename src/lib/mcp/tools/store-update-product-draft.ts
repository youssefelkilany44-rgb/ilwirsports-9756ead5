import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";

export default defineTool({
  name: "store_update_product_draft",
  title: "Update a product draft (visibility untouched)",
  description:
    "Staff only (admin/super_admin/store_manager). Updates product content via the product authority — visibility flags are stripped, so a draft stays a draft. Kind changes on ordered products are refused. Every call is audited. Never invent values the admin did not provide.",
  inputSchema: {
    product_id: z.string().uuid(),
    patch: z
      .record(z.string(), z.any())
      .refine((p) => Object.keys(p).length > 0, "patch must not be empty"),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ product_id, patch, trace_id }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const { updateProductDraft } = await import("@/lib/store/product-authority.server");
    try {
      const row = (await updateProductDraft({ id: product_id, ...(patch as Record<string, unknown>) }, {
        supabase: supabaseServiceRole() as never,
        userId: guard.userId,
      })) as Record<string, unknown>;
      await logAdminMutation(supabaseServiceRole(), guard.userId, "store.product_draft_update", {
        tool: "store_update_product_draft",
        table: "products",
        traceId: trace_id ?? null,
        rowCount: 1,
        extra: { product_id },
      });
      return jsonResult({ product_id, draft: row }, "product_draft");
    } catch (e) {
      return errorResult(e instanceof Error ? e.message : "Draft update failed", "draft_update_failed");
    }
  },
});
