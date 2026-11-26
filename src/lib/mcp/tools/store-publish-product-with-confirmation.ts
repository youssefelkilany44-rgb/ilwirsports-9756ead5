import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { productRailViewSchema, railFlagsSchema } from "@/lib/store/product-rail-policy";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { ALLOWED_PATCH_FIELDS } from "./draft-edit-product-fields";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";
import { classifyToolError } from "../_telemetry";

const FIELD_PATCH_TOOL = "store_apply_product_field_patch";

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint =
    mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(
    `store_publish_product_with_confirmation: ${mapped.message} — ${hint}`,
    mapped.code,
  );
}

export default defineTool({
  name: "store_publish_product_with_confirmation",
  title: "Publish a product via the product authority (two-step)",
  description:
    "Staff only (admin/store_manager). First call returns a readiness preview plus a 15-minute confirm token — publish happens ONLY on a second call echoing that token, and only if readiness still passes on fresh state. Supply apply_draft_id on both preview and confirmation to apply exactly one field patch without publishing; then preview the resulting product before publication. Every committed mutation is audited. Never invents price, stock, images, or identifiers.",
  inputSchema: {
    product_id: z.string().uuid(),
    confirm_token: z.string().max(512).optional(),
    apply_draft_id: z.string().uuid().optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  outputSchema: {
    product_publish_preview: z
      .object({
        product_id: z.string().uuid(),
        title: z.string().nullable(),
        publishable: z.boolean(),
        reasons: z.array(z.string()),
        publication_revision: z.string(),
        configuration_revision: z.string(),
        effective_payment_rails: railFlagsSchema,
        payment_rail_diagnostics: productRailViewSchema.shape.rails,
        confirm_token: z.string().optional(),
        next_action: z.string(),
        pending_field_patches: z.array(
          z.object({ draft_id: z.string().uuid(), created_at: z.string() }),
        ),
      })
      .optional(),
    product_publish_result: z
      .object({
        product_id: z.string().uuid(),
        published: z.boolean().nullable(),
        committed_published: z.literal(true),
        changed: z.boolean(),
        committed_changed: z.boolean(),
        replayed: z.boolean(),
        audit_id: z.string().uuid(),
        read_back: z.enum(["verified", "superseded", "unavailable"]),
        audit_failed: z.literal(false),
        product: z.object({
          id: z.string().uuid(),
          title: z.string().nullable().optional(),
          slug: z.string().nullable().optional(),
          is_active: z.boolean().optional(),
          catalog_visible: z.boolean().optional(),
          status: z.string().optional(),
        }),
      })
      .optional(),
    product_field_patch_preview: z
      .object({
        product_id: z.string().uuid(),
        apply_draft_id: z.string().uuid(),
        diff: z.record(z.string(), z.object({ before: z.unknown(), after: z.unknown() })),
        published: z.literal(false),
        confirm_token: z.string(),
        next_action: z.string(),
      })
      .optional(),
    product_field_patch_result: z
      .object({
        product_id: z.string().uuid(),
        field_patch_applied: z.literal(true),
        published: z.literal(false),
        changed: z.boolean(),
        audit_id: z.string().nullable(),
        next_action: z.string(),
      })
      .optional(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ product_id, confirm_token, apply_draft_id }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole();
    const ctxLike = { supabase: sb as never, userId: guard.userId };

    // Field patches are a separate signed operation. Never mutate a product
    // after the state covered by a publication confirmation has been approved.
    if (apply_draft_id) {
      const { data: draft, error: draftError } = await sb
        .from("product_ai_drafts")
        .select("id,product_id,snapshot")
        .eq("id", apply_draft_id)
        .maybeSingle();
      if (draftError) return safeDatabaseError("read the product field patch", draftError);
      const snap = (
        draft as {
          product_id?: string;
          snapshot?: { kind?: string; patch?: Record<string, unknown> };
        } | null
      )?.snapshot;
      if (
        !draft ||
        (draft as { product_id?: string }).product_id !== product_id ||
        snap?.kind !== "field_patch" ||
        !snap.patch ||
        typeof snap.patch !== "object" ||
        Array.isArray(snap.patch) ||
        !Object.keys(snap.patch).length
      )
        return errorResult("This draft is not a field patch for this product.", "invalid_draft");
      const allowed = new Set<string>(
        ALLOWED_PATCH_FIELDS.filter((k) => k !== "status" && k !== "is_active"),
      );
      if (Object.keys(snap.patch).some((k) => !allowed.has(k)))
        return errorResult("The draft contains fields this action cannot change.", "unknown_field");
      try {
        const { previewMutation, confirmMutation } =
          await import("@/lib/store/product-authority.server");
        const request = {
          productId: product_id,
          tool: "store_update_product_draft" as const,
          patch: snap.patch,
        };
        const preview = await previewMutation(request, ctxLike);
        const fp = fingerprintConfirmState({
          intent: "apply_field_patch_only",
          draft_id: apply_draft_id,
          diff_hash: preview.diffHash,
        });
        if (!confirm_token)
          return jsonResult(
            {
              product_id,
              apply_draft_id,
              diff: preview.diff,
              published: false,
              confirm_token: issueConfirmToken({
                actorId: guard.userId,
                tool: FIELD_PATCH_TOOL,
                target: product_id,
                fingerprint: fp,
              }),
              next_action:
                "Approve this exact field patch. After applying it, request a new publication preview.",
            },
            "product_field_patch_preview",
          );
        const redeemed = await redeemConfirmTokens(sb, {
          actorId: guard.userId,
          tool: FIELD_PATCH_TOOL,
          entries: [{ token: confirm_token, target: product_id, fingerprint: fp }],
        });
        if (!redeemed.ok)
          return errorResult(
            "Field patch confirmation refused; request a fresh preview.",
            redeemed.code,
          );
        const receipt = await confirmMutation({ ...request, diffHash: preview.diffHash }, ctxLike);
        return jsonResult(
          {
            product_id,
            field_patch_applied: true,
            published: false,
            changed: receipt.changed,
            audit_id: receipt.audit_id,
            next_action: "Request a fresh publication preview without apply_draft_id.",
          },
          "product_field_patch_result",
        );
      } catch (e) {
        return safeDatabaseError("apply the product field patch", e);
      }
    }
    const {
      previewProductPublication,
      publishProduct,
      PublishNotReadyError,
      PublicationConfirmationError,
      StaffAccessError,
    } = await import("@/lib/store/product-authority.server");
    try {
      if (!confirm_token) {
        const preview = await previewProductPublication({ productId: product_id }, ctxLike);
        // A failed draft read must not look like an empty draft list.
        const { data: drafts, error } = await sb
          .from("product_ai_drafts")
          .select("id, created_at, snapshot")
          .eq("product_id", product_id)
          .order("created_at", { ascending: false })
          .limit(5);
        if (error) return safeDatabaseError("read pending field patches", error);
        const pending_field_patches = (
          (drafts ?? []) as Array<{
            id: string;
            created_at: string;
            snapshot: { kind?: string } | null;
          }>
        )
          .filter((draft) => draft.snapshot?.kind === "field_patch")
          .map((draft) => ({ draft_id: draft.id, created_at: draft.created_at }));
        return jsonResult({ ...preview, pending_field_patches }, "product_publish_preview");
      }
      // The authority validates the signed envelope and reconciles a prior receipt
      // before fresh-state checks. SQL consumes the nonce with the mutation/audit.
      const row = await publishProduct(
        { productId: product_id, confirmToken: confirm_token },
        ctxLike,
      );
      return jsonResult(
        {
          product_id,
          published: row.published,
          committed_published: row.committed_published,
          changed: row.changed,
          committed_changed: row.committed_changed,
          replayed: row.replayed,
          audit_id: row.audit_id,
          read_back: row.read_back,
          audit_failed: false,
          product: {
            id: row.id,
            title: row.title,
            slug: row.slug,
            is_active: row.is_active,
            catalog_visible: row.catalog_visible,
            status: row.status,
          },
        },
        "product_publish_result",
      );
    } catch (error) {
      if (error instanceof PublishNotReadyError)
        return errorResult(
          "Can't publish product: " + error.reasons.join(", "),
          "PUBLISH_NOT_READY",
        );
      if (error instanceof StaffAccessError)
        return errorResult("Staff access required.", "STAFF_REQUIRED");
      if (error instanceof PublicationConfirmationError) {
        const fresh = [
          "confirm_token_expired",
          "confirm_token_stale",
          "publication_confirmation_required",
        ].includes(error.code);
        return errorResult(
          fresh
            ? "Publication confirmation refused; request a fresh preview."
            : "Publication was not verified. Retry with the same token to reconcile its receipt.",
          error.code,
        );
      }
      return safeDatabaseError("publish the product", error);
    }
  },
});
