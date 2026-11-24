import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";
import { withAuditOutcome } from "./_safe-store-error";
import { variantsInputSchema } from "@/lib/store-variant-input";
import {
  confirmVariants,
  previewVariants,
  StaffAccessError,
} from "@/lib/store/product-authority.server";
import { classifyToolError } from "../_telemetry";

function safeDatabaseError(error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: "Could not update product variants." });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`store_set_variants: ${mapped.message} — ${hint}`, mapped.code);
}

/**
 * 021 G7 / FR-026 — replace a product's owned variant set on the preview/confirm protocol.
 *
 * Preview (confirm absent or false) reads the current set and returns the replacement and a diff_hash. It
 * writes nothing. Confirm (confirm=true with that diff_hash) re-checks staff, refuses a changed set, and
 * applies the whole set in one database transaction with one audit row. An empty list needs clear=true. A
 * variant with any order history is never removed.
 */
export default defineTool({
  name: "store_set_variants",
  title: "Replace a product's variant set",
  description:
    "Staff only (admin/super_admin/store_manager). Replaces the owned variant set on the preview/confirm protocol. Call without confirm for the diff and diff_hash (nothing is written); then call with confirm=true and that diff_hash. Each variant has sku (nullable), size, color, stock, price_cents and an optional package_id; pass id to keep an existing variant. An empty list needs clear=true. A variant with orders cannot be removed. Never invent prices or stock: they come from the admin.",
  inputSchema: {
    product_id: z.string().uuid(),
    variants: variantsInputSchema,
    clear: z.boolean().default(false),
    confirm: z.boolean().default(false),
    diff_hash: z.string().min(16).max(128).optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id, variants, clear, confirm, diff_hash }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const authority = { supabase: supabaseForUser(ctx), userId: guard.userId };
    const request = { productId: product_id, variants, clear };

    try {
      if (!confirm) {
        const preview = await previewVariants(request, authority);
        return jsonResult(
          {
            mode: "preview",
            product_id,
            diff: preview.diff,
            diff_hash: preview.diffHash,
            confirmation_required: true,
          },
          "variants",
        );
      }
      if (!diff_hash) {
        return errorResult(
          "confirm=true needs the diff_hash from the preview. Call without confirm first.",
          "diff_hash_required",
        );
      }

      const applied = await confirmVariants({ ...request, diffHash: diff_hash }, authority);
      return jsonResult(
        withAuditOutcome(applied, { product_id, changed: applied.changed, audit_id: applied.audit_id }),
        "variants",
      );
    } catch (error) {
      if (error instanceof StaffAccessError) return errorResult("Staff access required for this product.", "forbidden");
      const message = error instanceof Error ? error.message : "";
      if (message.includes("variant_has_orders")) {
        return errorResult(
          "A variant with order history cannot be removed. Keep it in the set, or archive the product instead.",
          "variant_has_orders",
        );
      }
      if (message.includes("empty_requires_clear")) {
        return errorResult("An empty variant list clears every variant. Pass clear=true to confirm that.", "empty_requires_clear");
      }
      if (message.includes("not_owned")) {
        return errorResult("A variant id does not belong to this product.", "not_owned");
      }
      if (message.includes("unknown_field")) {
        return errorResult("A variant has a field this tool does not set.", "unknown_field");
      }
      if (message.includes("inventory_reserved_stock")) {
        return errorResult("Stock is held by checkout. Preserve the held quantity and preview again.", "conflict");
      }
      if (message.includes("stale_preview")) {
        return errorResult("The variants changed after the preview. Preview again for a new diff_hash.", "stale_preview");
      }
      if (message.includes("product_variants_sku_key") || message.includes("duplicate key")) {
        return errorResult("Two variants share a SKU. Make each SKU unique, or leave it blank.", "sku_conflict");
      }
      return safeDatabaseError(error);
    }
  },
});
