import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";
import { withAuditOutcome } from "./_safe-store-error";
import { draftPatchSchema } from "@/lib/store-product-schema";
import {
  assertDuePublishReady,
  confirmMutation,
  previewMutation,
  PublishNotReadyError,
  StaffAccessError,
} from "@/lib/store/product-authority.server";
import { classifyToolError } from "../_telemetry";

const TOOL = "store_update_product_draft" as const;

/** Failure tokens the authority and database can raise; anything else is a generic draft failure. */
const KNOWN_FAILURES = ["protected_field", "not_found", "stale_preview", "kind_locked", "unknown_tool", "idempotency_conflict", "capability_conflict"];

function safeDatabaseError(error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: "Could not update the product draft." });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`${TOOL}: ${mapped.message} — ${hint}`, mapped.code);
}

/**
 * 021 G3/G4/G5/G9 — update a product's draft content on the shared preview/confirm protocol.
 *
 * The patch is typed by draftPatchSchema: an allowlist with `.strict()`, so an unknown key is refused
 * before anything is read. Preview (confirm absent or false) writes nothing and returns a diff_hash.
 * Confirm needs that diff_hash, re-checks staff, refuses a changed product (stale_preview), and writes the
 * change with exactly one audit row in one database transaction. Visibility stays untouched: a draft stays
 * a draft. A due publish_at is refused unless the product passes readiness.
 */
export default defineTool({
  name: TOOL,
  title: "Update a product draft (visibility untouched)",
  description:
    "Staff only (admin/super_admin/store_manager). Updates product content on the preview/confirm protocol. Call without confirm to preview the diff and get a diff_hash (nothing is written); call again with confirm=true and that diff_hash to apply. Visibility flags are never patchable here, so a draft stays a draft. Unknown fields are refused. For PDP content use description (short paragraphs and verified facts), metadata.benefits (SKU-specific strings), pillars (iman, leadership, workrate, ikhlas, respect), use save_product_draft.page_sections then publish_product_page for ordered custom sections, and faq. Read existing metadata and preserve unrelated keys. Do not copy apparel claims to downloads, external items or XP. Use 1600x2000 4:5 master, WebP/AVIF, short edge >=1200 px, <=1.5 MB, specific alt text. Never invent values the admin did not provide.",
  inputSchema: {
    product_id: z.string().uuid(),
    patch: draftPatchSchema.refine((p) => Object.keys(p).length > 0, "patch must not be empty"),
    confirm: z.boolean().default(false),
    diff_hash: z.string().min(16).max(128).optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id, patch, confirm, diff_hash }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const authority = { supabase: supabaseForUser(ctx), userId: guard.userId };
    const input = { productId: product_id, tool: TOOL, patch: patch as Record<string, unknown> };

    try {
      // A due schedule must pass the same readiness gate as a manual publish, before anything is previewed.
      if (patch.publish_at && Date.parse(patch.publish_at) <= Date.now()) {
        await assertDuePublishReady(product_id, authority);
      }

      if (!confirm) {
        const preview = await previewMutation(input, authority);
        return jsonResult(
          {
            mode: "preview",
            product_id,
            diff: preview.diff,
            diff_hash: preview.diffHash,
            confirmation_required: true,
          },
          "product_draft",
        );
      }
      if (!diff_hash) {
        return errorResult(
          "confirm=true needs the diff_hash from the preview. Call without confirm first.",
          "diff_hash_required",
        );
      }

      const applied = await confirmMutation({ ...input, diffHash: diff_hash }, authority);
      return jsonResult(
        withAuditOutcome(applied, { product_id, changed: applied.changed, audit_id: applied.audit_id }),
        "product_draft",
      );
    } catch (error) {
      if (error instanceof StaffAccessError) return errorResult("Staff access required for this product.", "forbidden");
      if (error instanceof PublishNotReadyError) {
        return errorResult(`Not ready to publish: ${error.reasons.join(", ")}`, "not_ready");
      }
      const message = error instanceof Error ? error.message : "";
      const code = KNOWN_FAILURES.find((token) => message.includes(token));
      if (code === "stale_preview") {
        return errorResult("The product changed after the preview. Preview again for a new diff_hash.", "stale_preview");
      }
      if (code === "protected_field") {
        return errorResult("A protected or visibility field cannot be changed here.", "unknown_field");
      }
      if (code === "capability_conflict") {
        return errorResult(
          "A live product must keep a price above zero unless its billing line is free. Change the price or the billing line together.",
          "capability_conflict",
        );
      }
      if (code) return errorResult(`Draft update refused: ${code}`, code);
      return safeDatabaseError(error);
    }
  },
});
