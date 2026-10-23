import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import {
  approveManualPayment,
  rejectManualPayment,
} from "@/lib/admin.functions";
import {
  markOrganizerPayoutFailed,
  markOrganizerPayoutPaid,
} from "@/lib/payouts.functions";
import { replayHitpayCompletedWebhook } from "@/lib/hitpay-replay.functions";
import {
  errorResult,
  guardError,
  jsonResult,
  requireAdmin,
  supabaseServiceRole,
} from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import {
  fingerprintPublishState,
  issuePublishConfirmToken,
  verifyPublishConfirmToken,
} from "./_store-publish-confirm";

export default defineTool({
  name: "admin_payments_action",
  title: "ILWIR Admin: payment & payout actions (preview & confirm)",
  description:
    "Admin-only payment action tool supporting approve_manual, reject_manual, mark_payout, and retry_webhook. Requires reason (>=8 chars) and a two-step preview -> confirm_token handshake, then logs to store_audit_log.",
  inputSchema: {
    action: z
      .enum(["approve_manual", "reject_manual", "mark_payout", "retry_webhook"])
      .describe("Payment action to perform."),
    reason: z
      .string()
      .trim()
      .min(8)
      .max(500)
      .describe("Mandatory audit reason (8-500 chars)."),
    payment_id: z
      .string()
      .uuid()
      .optional()
      .describe("Target payment UUID for approve_manual or reject_manual."),
    payout_id: z
      .string()
      .uuid()
      .optional()
      .describe("Target organizer_payouts UUID for mark_payout."),
    payout_status: z
      .enum(["paid", "failed"])
      .optional()
      .describe("Target status for mark_payout ('paid' or 'failed', defaults to 'paid')."),
    payout_reference: z
      .string()
      .trim()
      .min(2)
      .max(120)
      .optional()
      .describe("Bank/transfer reference required when marking a payout as paid."),
    failure_reason: z
      .string()
      .trim()
      .min(3)
      .max(500)
      .optional()
      .describe("Failure reason when marking a payout as failed."),
    order_id: z
      .string()
      .uuid()
      .optional()
      .describe("Target order UUID for retry_webhook."),
    payment_request_id: z
      .string()
      .min(3)
      .max(128)
      .optional()
      .describe("Optional HitPay payment_request_id for retry_webhook."),
    amount: z
      .string()
      .regex(/^\d+(\.\d{1,2})?$/)
      .optional()
      .describe("Optional decimal amount string for retry_webhook."),
    currency: z.string().length(3).optional(),
    webhook_status: z
      .enum(["completed", "failed"])
      .optional()
      .describe("Webhook status for retry_webhook (defaults to 'completed')."),
    notes: z.string().trim().max(500).optional(),
    confirm_token: z
      .string()
      .max(512)
      .optional()
      .describe("Confirmation token returned by a prior preview call for the exact same parameters."),
    trace_id: z.string().max(120).optional(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);

    if (
      (input.action === "approve_manual" || input.action === "reject_manual") &&
      !input.payment_id
    ) {
      return errorResult(
        `${input.action} requires payment_id.`,
        "invalid_input",
      );
    }

    const payoutStatus = input.payout_status ?? "paid";
    if (input.action === "mark_payout") {
      if (!input.payout_id) {
        return errorResult("mark_payout requires payout_id.", "invalid_input");
      }
      if (payoutStatus === "paid" && !input.payout_reference) {
        return errorResult(
          "mark_payout with payout_status='paid' requires payout_reference.",
          "invalid_input",
        );
      }
    }

    if (input.action === "retry_webhook" && !input.order_id) {
      return errorResult("retry_webhook requires order_id.", "invalid_input");
    }

    const targetId =
      input.payment_id ??
      input.payout_id ??
      input.order_id ??
      `payments:${input.action}`;

    const previewPayload: Record<string, unknown> = {
      action: input.action,
      payment_id: input.payment_id ?? null,
      payout_id: input.payout_id ?? null,
      payout_status: input.action === "mark_payout" ? payoutStatus : null,
      payout_reference: input.payout_reference ?? null,
      failure_reason: input.failure_reason ?? null,
      order_id: input.order_id ?? null,
      payment_request_id: input.payment_request_id ?? null,
      amount: input.amount ?? null,
      currency: input.currency ?? null,
      webhook_status: input.webhook_status ?? null,
      notes: input.notes ?? null,
      reason: input.reason,
    };

    const fingerprint = fingerprintPublishState(previewPayload);

    if (!input.confirm_token) {
      const confirm_token = issuePublishConfirmToken({
        productId: targetId,
        fingerprint,
      });
      return jsonResult({
        mode: "preview",
        requires_confirmation: true,
        action: input.action,
        target_id: targetId,
        reason: input.reason,
        preview: previewPayload,
        confirm_token,
        next_action:
          "Re-call admin_payments_action with the exact same parameters and confirm_token to execute.",
      });
    }

    const verified = verifyPublishConfirmToken({
      token: input.confirm_token,
      productId: targetId,
      fingerprint,
    });
    if (!verified.ok) {
      return errorResult(
        `Payment action refused (${verified.code}). Request a fresh preview before confirming.`,
        verified.code,
      );
    }

    try {
      let result: unknown;
      let tableName = "payments";

      if (input.action === "approve_manual") {
        tableName = "payments";
        result = await approveManualPayment({
          data: {
            payment_id: input.payment_id!,
          },
        });
      } else if (input.action === "reject_manual") {
        tableName = "payments";
        result = await rejectManualPayment({
          data: {
            payment_id: input.payment_id!,
            reason: input.notes ?? input.reason,
          },
        });
      } else if (input.action === "mark_payout") {
        tableName = "organizer_payouts";
        if (payoutStatus === "paid") {
          result = await markOrganizerPayoutPaid({
            data: {
              payoutId: input.payout_id!,
              payoutReference: input.payout_reference!,
              notes: input.notes ?? input.reason,
            },
          });
        } else {
          result = await markOrganizerPayoutFailed({
            data: {
              payoutId: input.payout_id!,
              failureReason: input.failure_reason ?? input.reason,
            },
          });
        }
      } else if (input.action === "retry_webhook") {
        tableName = "webhook_events";
        result = await replayHitpayCompletedWebhook({
          data: {
            orderId: input.order_id!,
            status: input.webhook_status,
          },
        });
      }

      const sb = supabaseServiceRole();
      await logAdminMutation(sb, guard.userId, `payments.${input.action}`, {
        tool: "admin_payments_action",
        table: tableName,
        traceId: input.trace_id ?? null,
        rowCount: 1,
        patch: previewPayload,
        extra: {
          reason: input.reason,
          target_id: targetId,
        },
      });

      return jsonResult({
        ok: true,
        mode: "confirmed",
        action: input.action,
        target_id: targetId,
        reason: input.reason,
        result,
      });
    } catch (err: any) {
      return errorResult(
        err?.message || "Payment action failed.",
        "payment_action_failed",
      );
    }
  },
});
