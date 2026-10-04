import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";

export default defineTool({
  name: "store_create_product_draft",
  title: "Create a product draft (inactive)",
  description:
    "Staff only (admin/super_admin/store_manager). Creates an INACTIVE product draft via the product authority — visibility is forced off, never inferred. Every call is audited. Never invent price, stock, images, or identifiers: omit what the admin did not provide.",
  inputSchema: {
    title: z.string().min(1).max(150),
    slug: z.string().min(1).max(120),
    description: z.string().min(1).max(8000).optional(),
    price_cents: z.number().int().min(0).optional(),
    currency: z.string().length(3).optional(),
    product_kind: z.enum(["physical", "digital_download", "external_link", "power_up"]).optional(),
    billing_model: z.enum(["one_time", "free"]).optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const { createProductDraft } = await import("@/lib/store/product-authority.server");
    const { trace_id, ...fields } = input as Record<string, unknown>;
    try {
      const row = (await createProductDraft(fields, {
        supabase: supabaseServiceRole() as never,
        userId: guard.userId,
      })) as Record<string, unknown>;
      await logAdminMutation(supabaseServiceRole(), guard.userId, "store.product_draft_create", {
        tool: "store_create_product_draft",
        table: "products",
        traceId: (trace_id as string | null) ?? null,
        rowCount: 1,
        extra: { product_id: row?.id ?? null },
      });
      return jsonResult({ product_id: row?.id ?? null, draft: row }, "product_draft");
    } catch (e) {
      return errorResult(e instanceof Error ? e.message : "Draft creation failed", "draft_create_failed");
    }
  },
});
