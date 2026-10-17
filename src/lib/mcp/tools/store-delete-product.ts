import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";

/**
 * 021 G2 — permanently delete a product, but only when it has no order history.
 *
 * The check and the delete run inside ONE database transaction (the
 * delete_store_product_if_unordered RPC): it locks the product row, checks every variant's order
 * history with no sample cap, and maps a foreign-key race to has_orders. The RPC is service-role
 * only, so this tool does the staff check first and passes the verified user as p_actor.
 * A product with orders is never deleted; the tool points the caller at archive instead.
 */
export default defineTool({
  name: "store_delete_product",
  title: "Delete a product that has no orders",
  description:
    "Staff only (admin/super_admin/store_manager). Permanently deletes a product, but only when no order has ever included it. A product with orders is refused with has_orders: use store_set_product_active with mode='archive' instead. Requires confirm=true — call without it first to see the preview.",
  inputSchema: {
    product_id: z.string().uuid(),
    confirm: z.boolean().default(false),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  handler: async ({ product_id, confirm }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole() as any;

    const { data: before, error: readErr } = await sb
      .from("products")
      .select("id, title, slug, status, is_active, catalog_visible")
      .eq("id", product_id)
      .maybeSingle();
    if (readErr) return errorResult("Could not read the product", "read_failed");
    if (!before) return errorResult("Product not found", "not_found");

    if (!confirm) {
      return jsonResult(
        {
          preview: { product_id, title: before.title, status: before.status },
          confirmation_required: true,
          next_action:
            "Confirm that this product should be permanently deleted. Products with orders cannot be deleted; they must be archived. Call again with confirm=true.",
        },
        "product_delete",
      );
    }

    const { data: outcome, error } = await sb.rpc("delete_store_product_if_unordered", {
      p_product_id: product_id,
      p_actor: guard.userId,
    });
    if (error) return errorResult(error.message, "delete_failed");

    if (outcome === "has_orders") {
      return errorResult(
        "This product has orders, so it cannot be deleted. Archive it instead: store_set_product_active with mode='archive' hides it and keeps order history intact.",
        "has_orders",
      );
    }
    if (outcome === "not_found") return errorResult("Product not found", "not_found");
    if (outcome !== "deleted") return errorResult("Unexpected delete outcome", "delete_failed");

    await sb.from("store_audit_log").insert({
      actor: guard.userId,
      action: "mcp.store_delete_product",
      entity: "products",
      entity_id: product_id,
      before: { title: before.title, status: before.status },
      after: { deleted: true },
    });
    return jsonResult({ product_id, deleted: true }, "product_delete");
  },
});
