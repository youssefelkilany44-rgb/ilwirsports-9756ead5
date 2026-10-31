import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";

const TOOL_NAME = "admin_set_product_payment_rails";

const paymentRailsSchema = z
  .object({
    hitpay: z.boolean(),
    whatsapp: z.boolean(),
    duitnow: z.boolean(),
  })
  .strict();

const rawInputShape = {
  product_id: z.string().uuid(),
  payment_rails: paymentRailsSchema,
  confirm_token: z.string().max(512).optional(),
};

export default defineTool({
  name: TOOL_NAME,
  title: "Admin: set product payment rails (preview & confirm)",
  description:
    "Staff only (admin/super_admin/store_manager). Two-step management of per-product payment rails (HitPay, WhatsApp, DuitNow QR). Power-up / Boost XP products are locked to HitPay only; active paid products must have at least one rail enabled. First call returns preview and 15-minute confirm_token; second call updates products.payment_rails and logs to store_audit_log.",
  inputSchema: rawInputShape,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input: unknown, ctx) => {
    const strictValidator = z.object(rawInputShape).strict();
    const parsed = strictValidator.safeParse(input);
    if (!parsed.success) {
      return errorResult(
        `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")} — check parameters`,
        "invalid_input",
      );
    }
    const val = parsed.data;

    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    const sb = supabaseServiceRole();

    // Verify product exists and read current configuration
    const { data: prod, error: prodErr } = await sb
      .from("products")
      .select("id, title, product_kind, price_cents, is_active, payment_rails")
      .eq("id", val.product_id)
      .maybeSingle();

    if (prodErr) {
      return errorResult(`Database query failed: ${prodErr.message} — retry once`, "query_failed");
    }
    if (!prod) {
      return errorResult("Product not found — verify the product_id", "not_found");
    }

    // Power-up / Boost XP products are locked to HitPay only (Amendment A1/A2)
    if (prod.product_kind === "power_up" && (val.payment_rails.whatsapp || val.payment_rails.duitnow)) {
      return errorResult(
        "Boost XP power_up products only support HitPay — set whatsapp and duitnow to false",
        "rail_not_allowed_for_domain",
      );
    }

    // Active paid products must have at least one payment rail enabled
    const priceCents = prod.price_cents ?? 0;
    if (
      priceCents > 0 &&
      prod.is_active &&
      !val.payment_rails.hitpay &&
      !val.payment_rails.whatsapp &&
      !val.payment_rails.duitnow
    ) {
      return errorResult(
        "At least one payment rail must be enabled for active paid products — enable HitPay, WhatsApp, or DuitNow",
        "product_needs_a_rail",
      );
    }

    // Check global settings for rail readiness warnings
    const warnings: string[] = [];
    try {
      const { data: settings } = await sb.from("hitpay_settings").select("*").limit(1).maybeSingle();
      if (settings) {
        if (val.payment_rails.duitnow && (!settings.duitnow_enabled || !settings.duitnow_qr_image_url)) {
          warnings.push("DuitNow is enabled for this product, but store DuitNow QR is not configured globally.");
        }
        if (val.payment_rails.whatsapp && (!settings.whatsapp_enabled || !settings.whatsapp_number)) {
          warnings.push("WhatsApp is enabled for this product, but WhatsApp number is not configured globally.");
        }
        if (val.payment_rails.hitpay && !settings.hitpay_enabled) {
          warnings.push("HitPay is enabled for this product, but HitPay rail is disabled globally.");
        }
      }
    } catch {
      // Non-blocking warning check
    }

    const currentRails = (prod.payment_rails as { hitpay: boolean; whatsapp: boolean; duitnow: boolean } | null) ?? {
      hitpay: true,
      whatsapp: true,
      duitnow: true,
    };

    const previewState = {
      action: "set_product_payment_rails" as const,
      product_id: val.product_id,
      payment_rails: val.payment_rails,
    };
    const fingerprint = fingerprintConfirmState(previewState);

    // Preview step
    if (!val.confirm_token) {
      const confirm_token = issueConfirmToken({
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: val.product_id,
        fingerprint,
      });
      return jsonResult(
        {
          mode: "preview",
          product_id: val.product_id,
          title: prod.title,
          product_kind: prod.product_kind,
          price_cents: priceCents,
          is_active: prod.is_active,
          current_rails: currentRails,
          proposed_rails: val.payment_rails,
          warnings: warnings.length > 0 ? warnings : undefined,
          confirm_token,
          next: `Review proposed payment rails. Call ${TOOL_NAME} again with identical inputs and confirm_token to execute.`,
        },
        "payment_rails_preview",
      );
    }

    // Execution step: redeem confirm token
    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: val.confirm_token, target: val.product_id, fingerprint }],
    });
    if (!redeemed.ok) {
      return errorResult(`Token expired or used — request a new plan (${redeemed.code})`, redeemed.code);
    }

    const { error: updateErr } = await sb
      .from("products")
      .update({ payment_rails: val.payment_rails as any })
      .eq("id", val.product_id);

    if (updateErr) {
      if (updateErr.message.includes("column") && updateErr.message.includes("payment_rails")) {
        return errorResult(
          "payment_rails column pending migration M4 — apply migration first",
          "feature_pending_migration",
        );
      }
      return errorResult(
        `Failed to update product payment rails: ${updateErr.message} — retry once`,
        "update_failed",
      );
    }

    // Log to store_audit_log
    try {
      await sb.from("store_audit_log").insert({
        action: "store.product_payment_rails_updated",
        actor: guard.userId,
        entity: "product",
        entity_id: val.product_id,
        before: currentRails as any,
        after: val.payment_rails as any,
      });
    } catch (auditErr: any) {
      console.warn("[admin_set_product_payment_rails] audit log write skipped:", auditErr?.message);
    }

    return jsonResult(
      {
        ok: true,
        product_id: val.product_id,
        title: prod.title,
        payment_rails: val.payment_rails,
        warnings: warnings.length > 0 ? warnings : undefined,
      },
      "payment_rails_result",
    );
  },
});
