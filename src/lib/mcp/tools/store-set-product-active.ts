import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { withAuditOutcome } from "./_safe-store-error";
import { classifyToolError } from "../_telemetry";

/**
 * Spec 016 FR-016-20 — take a product off the storefront. Unpublish, archive and restore all run through the product
 * authority's preview/confirm protocol (021 converge T067). The authority owns the hash, the stale check and the
 * single durable audit row, so this tool writes nothing itself. Publishing is NOT offered here — it stays with
 * store_publish_product_with_confirmation.
 */
const REFUSAL_MESSAGES: Record<string, string> = {
  stale_preview: "The product changed after the preview. Preview again for a new diff_hash.",
  not_archived: "Only an archived product can be restored. Use mode 'unpublish' to take a live product off the storefront.",
  restore_required: "An archived product can only be restored explicitly, never unpublished into a draft.",
  invalid_visibility_intent: "The visibility operation does not match its authorized intent.",
  not_found: "Product not found",
  idempotency_conflict: "The confirmation does not match the original operation receipt.",
};

function visibilityError(e: unknown) {
  const message = e instanceof Error ? e.message : "Visibility change failed";
  if (message in REFUSAL_MESSAGES) {
    return errorResult(
      `store_set_product_active: ${REFUSAL_MESSAGES[message]} — Refresh the product and request a new preview if needed.`,
      message,
    );
  }
  const postgresCode = String((e as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: "Could not change product visibility." });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`store_set_product_active: ${mapped.message} — ${hint}`, mapped.code);
}

export default defineTool({
  name: "store_set_product_active",
  title: "Unpublish, archive or restore a product",
  description:
    "Staff only (admin/super_admin/store_manager). Takes a product off the storefront: mode='unpublish' returns it to an inactive draft; mode='archive' archives it (hidden, kept for order history); mode='restore' returns an archived product to a hidden, inactive draft. Call without confirm first to see the preview and diff_hash; then call with confirm=true and that diff_hash. A changed product is refused as stale_preview. To PUBLISH use store_publish_product_with_confirmation instead; this tool never publishes.",
  inputSchema: {
    product_id: z.string().uuid(),
    mode: z.enum(["unpublish", "archive", "restore"]).default("unpublish"),
    confirm: z.boolean().default(false),
    // Converge T067 / FR-030: confirm binds to the diff the preview showed, so a changed product is refused.
    diff_hash: z.string().min(16).max(128).optional(),
    // 021 T071: no trace_id. The one audit row is written by the database confirm from the product trigger, which has
    // no field for it, so accepting the argument would drop it silently. A caller that still sends it is not rejected.
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id, mode, confirm, diff_hash }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole() as any;
    const { data: before, error: readErr } = await sb
      .from("products")
      .select("id, title, slug, is_active, status, catalog_visible")
      .eq("id", product_id)
      .maybeSingle();
    if (readErr) return visibilityError(readErr);
    if (!before) return errorResult("Product not found", "not_found");

    // 021 G1: restore only ever acts on an archived product. Anything else is refused, never
    // silently re-drafted, so an active or unpublished product is not disturbed.
    if (!confirm && mode === "restore" && before.status !== "archived") {
      return errorResult(REFUSAL_MESSAGES.not_archived, "not_archived");
    }

    const preview = {
      product_id,
      title: before.title,
      current: { is_active: before.is_active, status: before.status, catalog_visible: before.catalog_visible },
      after:
        mode === "archive"
          ? { is_active: false, status: "archived", catalog_visible: false }
          : { is_active: false, status: "draft", catalog_visible: false },
    };
    const authority = { supabase: sb as never, userId: guard.userId };
    const { previewVisibilityChange, confirmVisibilityChange } = await import("@/lib/store/product-authority.server");

    if (!confirm) {
      let previewed;
      try {
        previewed = await previewVisibilityChange({ productId: product_id, mode }, authority);
      } catch (e) {
        return visibilityError(e);
      }
      return jsonResult(
        {
          preview,
          diff_hash: previewed.diffHash,
          confirmation_required: true,
          next_action: "Confirm with the owner that this product should leave the storefront, then call again with confirm=true.",
          // Reported before the change, so the operator sees the suffix a restore would apply.
          ...(previewed.slugSuffixed ? { slug_suffixed: previewed.slugSuffixed } : {}),
        },
        "product_visibility",
      );
    }
    if (!diff_hash) {
      return errorResult("confirm=true needs the diff_hash from the preview. Call without confirm first.", "diff_hash_required");
    }

    let confirmed;
    try {
      confirmed = await confirmVisibilityChange({ productId: product_id, mode, diffHash: diff_hash }, authority);
    } catch (e) {
      return visibilityError(e);
    }
    const row = confirmed.row as Record<string, any> | null;
    return jsonResult(
      withAuditOutcome(confirmed, {
        product_id,
        mode,
        unchanged: !confirmed.changed,
        audit_id: confirmed.audit_id,
        is_active: row?.is_active ?? false,
        status: row?.status ?? (mode === "archive" ? "archived" : "draft"),
        catalog_visible: row?.catalog_visible ?? false,
        // Set only when a restore had to suffix a colliding slug. Reported, never silent.
        ...(confirmed.slugSuffixed ? { slug_suffixed: confirmed.slugSuffixed } : {}),
      }),
      "product_visibility",
    );
  },
});
