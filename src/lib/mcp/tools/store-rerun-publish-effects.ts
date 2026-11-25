/**
 * Spec 019 FR-019-12 — staff-only retry for publish side effects.
 *
 * `onProductPublished` (publish-effects.server.ts) fills product SEO, upserts
 * the auto article and queues the launch announcement, each step isolated so a
 * failure never blocks the publish. When a step failed at publish time this
 * tool re-runs the whole effect chain for an already-published product. It is
 * the documented retry path. Audited.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { classifyToolError } from "../_telemetry";

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`store_rerun_publish_effects: ${mapped.message} — ${hint}`, mapped.code);
}

export default defineTool({
  name: "store_rerun_publish_effects",
  title: "Re-run publish effects for a product",
  description:
    "Staff only (admin/super_admin/store_manager). Re-runs the publish side effects (product SEO fill, article research queue, launch announcement) for an already-published product. Use this to retry an effect that failed when the product was published. Audited. Returns the per-step effects result.",
  inputSchema: {
    product_id: z.string().uuid(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id, trace_id }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    const sb = supabaseServiceRole();
    const { data: product, error: readErr } = await sb
      .from("products")
      .select("id, title, slug, status, is_active, catalog_visible, archived_at")
      .eq("id", product_id)
      .maybeSingle();
    if (readErr) return safeDatabaseError("read the product", readErr);
    if (!product) return errorResult("Product not found", "not_found");
    if (product.is_active !== true || product.status !== "published" ||
        product.catalog_visible !== true || product.archived_at) {
      return errorResult(
        "Product is not published — publish it first; publish effects only run on live products.",
        "not_published",
      );
    }

    let effects: { ok: boolean; failed: string[]; steps: Record<string, unknown> };
    try {
      const { onProductPublished } = await import("@/lib/store/publish-effects.server");
      effects = await onProductPublished(product_id, { userId: guard.userId });
    } catch (e) {
      return safeDatabaseError("run the product publish effects", e);
    }

    try {
      await logAdminMutation(sb, guard.userId, "mcp.store_rerun_publish_effects", {
        tool: "store_rerun_publish_effects",
        table: "products",
        traceId: trace_id ?? null,
        rowCount: 1,
        extra: {
          product_id,
          effects_ok: effects.ok,
          failed_steps: effects.failed,
          steps: effects.steps,
        },
      });
    } catch {
      return errorResult(
        "store_rerun_publish_effects: Publish effects ran, but the audit entry could not be verified. — Ask a store admin to check the audit log before retrying.",
        "audit_failed",
      );
    }

    return jsonResult({ product_id, effects }, "publish_effects");
  },
});
