import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { evaluatePublishReadiness } from "@/lib/store-product-truth";
import { auditSurface } from "@/lib/store/product-audit-surface";
import { ALLOWED_PATCH_FIELDS } from "./draft-edit-product-fields";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
} from "./_confirm-token";
import { classifyToolError } from "../_telemetry";

const TOOL_NAME = "store_publish_product_with_confirmation";

const READINESS_SELECT =
  "id, title, slug, description, price_cents, currency, billing_model, product_kind, external_url, is_active, status, archived_at, draft_of, metadata, product_images(url, alt), product_variants(size, color, stock, price_cents), product_digital_assets(storage_path, is_current)";

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`store_publish_product_with_confirmation: ${mapped.message} — ${hint}`, mapped.code);
}

function normalizedDigitalType(product: Record<string, unknown>): string | null {
  const metadata = product.metadata;
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const value = (metadata as Record<string, unknown>).digital_type;
  // Readiness and delivery treat subtype values as case-sensitive; normalize
  // whitespace only so case-only changes still stale a preview token.
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

async function readForReadiness(sb: ReturnType<typeof supabaseServiceRole>, productId: string) {
  const { data: product, error } = await sb
    .from("products")
    .select(READINESS_SELECT)
    .eq("id", productId)
    .maybeSingle();
  if (error) throw error;
  if (!product) return null;
  return product as Record<string, unknown>;
}

function fingerprintOf(product: Record<string, unknown>): string {
  const readiness = evaluatePublishReadiness(product as never);
  return fingerprintConfirmState({
    product_id: product.id,
    reasons: readiness.reasons,
    title: product.title,
    price_cents: product.price_cents,
    product_kind: product.product_kind,
    digital_type: normalizedDigitalType(product),
    asset_count: ((product.product_digital_assets ?? []) as unknown[]).length,
    variant_count: ((product.product_variants ?? []) as unknown[]).length,
    readiness_ok: readiness.ok,
  });
}

export default defineTool({
  name: "store_publish_product_with_confirmation",
  title: "Publish a product via the product authority (two-step)",
  description:
    "Staff only (admin/store_manager). First call returns a readiness preview plus a 15-minute confirm token — publish happens ONLY on a second call echoing that token, and only if readiness still passes on fresh state. Optionally applies one explicit field_patch draft at confirm time. Every call is audited. Never invents price, stock, images, or identifiers.",
  inputSchema: {
    product_id: z.string().uuid(),
    confirm_token: z.string().max(512).optional(),
    apply_draft_id: z.string().uuid().optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id, confirm_token, apply_draft_id, trace_id }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole();
    const ctxLike = { supabase: sb as never, userId: guard.userId };

    // Pending field patches are visible at preview; one may be applied
    // explicitly at confirm time — never silently.
    const { data: drafts } = await sb
      .from("product_ai_drafts")
      .select("id, created_at, snapshot")
      .eq("product_id", product_id)
      .order("created_at", { ascending: false })
      .limit(5);
    const patches = ((drafts ?? []) as Array<{ id: string; created_at: string; snapshot: { kind?: string } }>)
      .filter((d) => (d.snapshot as { kind?: string } | null)?.kind === "field_patch")
      .map((d) => ({ draft_id: d.id, created_at: d.created_at }));

    if (!confirm_token) {
      let product: Record<string, unknown> | null;
      try {
        product = await readForReadiness(sb, product_id);
      } catch (e) {
        return safeDatabaseError("read product publish readiness", e);
      }
      if (!product) return errorResult("Product not found", "not_found");
      const readiness = evaluatePublishReadiness(product as never);
      const payload = {
        product_id,
        title: product.title,
        publishable: readiness.ok,
        reasons: readiness.reasons,
        pending_field_patches: patches,
        ...(readiness.ok
          ? {
              confirm_token: issueConfirmToken({
                actorId: guard.userId,
                tool: TOOL_NAME,
                target: product_id,
                fingerprint: fingerprintOf(product),
              }),
              next_action:
                "Show this preview to the admin. Publish only after they explicitly approve, by calling again with confirm_token (and optionally apply_draft_id).",
            }
          : { next_action: "Fix every reason, then request this preview again." }),
      };
      return jsonResult(payload, "product_publish_preview");
    }

    // Confirm path: verify the token against FRESH state first.
    let fresh: Record<string, unknown> | null;
    try {
      fresh = await readForReadiness(sb, product_id);
    } catch (e) {
      return safeDatabaseError("verify fresh product publish readiness", e);
    }
    if (!fresh) return errorResult("Product not found", "not_found");
    // Verify (actor, tool, target, fresh fingerprint) and spend the nonce before any write.
    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: confirm_token, target: product_id, fingerprint: fingerprintOf(fresh) }],
    });
    if (!redeemed.ok) {
      const advice =
        redeemed.code === "confirm_token_expired"
          ? "Request a fresh preview."
          : redeemed.code === "confirm_token_stale"
            ? "The product changed since the preview — request a fresh preview."
            : redeemed.code === "confirm_token_used"
              ? "This confirm_token was already used. Request a fresh preview."
              : "Echo the confirm_token from the preview unchanged.";
      return errorResult(`Publish refused (${redeemed.code}). ${advice}`, redeemed.code);
    }

    const { publishProduct, updateProductDraft, PublishNotReadyError } = await import(
      "@/lib/store/product-authority.server"
    );
    try {
      if (apply_draft_id) {
        const { data: draft, error: draftError } = await sb
          .from("product_ai_drafts")
          .select("id, product_id, snapshot")
          .eq("id", apply_draft_id)
          .maybeSingle();
        if (draftError) return safeDatabaseError("read the product field patch", draftError);
        const snap = (draft as { product_id?: string; snapshot?: { kind?: string; patch?: Record<string, unknown> } } | null)?.snapshot;
        if (!draft || (draft as { product_id?: string }).product_id !== product_id || snap?.kind !== "field_patch") {
          return errorResult(
            "store_publish_product_with_confirmation: This draft is not a field patch for this product. — Choose a field patch belonging to this product.",
            "invalid_draft",
          );
        }
        const patch = snap?.patch ?? {};
        const allowed = new Set<string>(ALLOWED_PATCH_FIELDS as readonly string[]);
        const rejected = Object.keys(patch).filter((k) => !allowed.has(k));
        if (rejected.length) {
          return errorResult(
            "store_publish_product_with_confirmation: The draft contains fields this action cannot change. — Create a draft with only supported product fields.",
            "unknown_field",
          );
        }
        await updateProductDraft({ id: product_id, ...patch }, ctxLike);
      }
      // Readiness re-runs inside publishProduct on post-patch state.
      const row = (await publishProduct({ productId: product_id, idempotencyKey: confirm_token }, ctxLike)) as Record<string, unknown>;
      // C2-06: a publish that committed but whose audit row failed says so here, with the trace id (never silent).
      return jsonResult(
        { product_id, published: true, ...auditSurface(row), product: row },
        "product_publish_result",
      );
    } catch (e) {
      if (e instanceof PublishNotReadyError) {
        return errorResult(`Can't publish product: ${e.reasons.join(", ")}`, "PUBLISH_NOT_READY");
      }
      return safeDatabaseError("publish the product", e);
    }
  },
});
