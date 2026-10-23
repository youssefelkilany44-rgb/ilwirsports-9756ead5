import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";
import { previewDelete, confirmDelete } from "@/lib/store/product-authority.server";
import { classifyToolError } from "../_telemetry";

function safeDatabaseError(error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: "Could not delete the product." });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`store_delete_product: ${mapped.message} — ${hint}`, mapped.code);
}

/**
 * 021 G2 — permanently delete a product, but only when it has no order history, on the shared
 * preview/confirm protocol.
 *
 * Preview (confirm absent or false) reads the product and returns the removal and a diff_hash. It writes
 * nothing. Confirm (confirm=true with the diff_hash) re-checks staff, refuses a changed product with
 * stale_preview, and deletes inside one database transaction that writes exactly one audit row. A product
 * with any order history is never deleted; the tool points the caller at archive instead.
 */
export default defineTool({
  name: "store_delete_product",
  title: "Delete a product that has no orders",
  description:
    "Staff only (admin/super_admin/store_manager). Permanently deletes a product, but only when no order has ever included it. Call without confirm first to get the preview and diff_hash (nothing is written). Then call again with confirm=true and that diff_hash. A product with orders is refused with has_orders: use store_set_product_active with mode='archive' instead.",
  inputSchema: {
    product_id: z.string().uuid(),
    confirm: z.boolean().default(false),
    diff_hash: z.string().min(16).max(128).optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id, confirm, diff_hash }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const authority = { supabase: supabaseForUser(ctx), userId: guard.userId };

    try {
      if (!confirm) {
        const preview = await previewDelete(product_id, authority);
        return jsonResult(
          {
            mode: "preview",
            product_id,
            diff: preview.diff,
            diff_hash: preview.diffHash,
            confirmation_required: true,
            next_action:
              "Confirm that this product should be permanently deleted. Products with orders cannot be deleted; they must be archived. Call again with confirm=true and this diff_hash.",
          },
          "product_delete",
        );
      }
      if (!diff_hash) {
        return errorResult(
          "confirm=true needs the diff_hash from the preview. Call without confirm first.",
          "diff_hash_required",
        );
      }

      const applied = await confirmDelete({ productId: product_id, diffHash: diff_hash }, authority);
      if (applied.outcome === "has_orders") {
        return errorResult(
          "This product has orders, so it cannot be deleted. Archive it instead: store_set_product_active with mode='archive' hides it and keeps order history intact.",
          "has_orders",
        );
      }
      if (applied.outcome === "not_found") return errorResult("Product not found", "not_found");
      return jsonResult(
        {
          product_id,
          deleted: applied.outcome === "deleted",
          changed: applied.changed,
          audit_id: applied.audit_id,
        },
        "product_delete",
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (error instanceof Error && error.name === "StaffAccessError") {
        return errorResult("Staff access required for this product.", "forbidden");
      }
      if (message.includes("stale_preview")) {
        return errorResult(
          "The product changed after the preview. Call again without confirm to get a new diff_hash.",
          "stale_preview",
        );
      }
      if (message === "not_found") return errorResult("Product not found", "not_found");
      return safeDatabaseError(error);
    }
  },
});
