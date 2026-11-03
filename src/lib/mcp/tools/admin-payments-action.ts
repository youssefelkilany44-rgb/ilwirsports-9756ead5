import { defineTool } from "@lovable.dev/mcp-js";
import { randomUUID } from "node:crypto";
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
import { requestMatchesStaffContext } from "./_admin-pulse";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
} from "./_confirm-token";

const TOOL_NAME = "admin_payments_action";

type Sb = ReturnType<typeof supabaseServiceRole>;

/** Payer shown as first letter + bullets; never a full name, email or phone. */
async function maskedPayer(sb: Sb, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const { data } = await sb.from("profiles").select("display_name").eq("id", userId).maybeSingle();
  const name = typeof (data as { display_name?: unknown } | null)?.display_name === "string"
    ? ((data as { display_name: string }).display_name).trim()
    : "";
  return name ? `${name.charAt(0)}•••` : "•••";
}

/** Loads the record the admin is about to act on, so the preview shows what will change. */
async function loadPreviewRecord(
  sb: Sb,
  input: { action: string; payment_id?: string; payout_id?: string; order_id?: string },
): Promise<{ ok: true; record: Record<string, unknown> } | { ok: false; message: string }> {
  if (input.action === "approve_manual" || input.action === "reject_manual") {
    const { data, error } = await sb
      .from("payments")
      .select("id, order_id, amount_cents, currency, status, user_id")
      .eq("id", input.payment_id!)
      .maybeSingle();
    if (error) return { ok: false, message: "Could not load payment." };
    if (!data) return { ok: false, message: "Payment not found." };
    const row = data as Record<string, unknown>;
    return {
      ok: true,
      record: {
        payment_id: row.id,
        order_id: row.order_id ?? null,
        amount_cents: row.amount_cents,
        currency: row.currency,
        state: row.status,
        payer: await maskedPayer(sb, (row.user_id as string | null) ?? null),
      },
    };
  }
  if (input.action === "mark_payout") {
    const { data, error } = await sb
      .from("organizer_payouts")
      .select("id, status, gross_cents, commission_cents, net_cents, order_count, organizer_user_id")
      .eq("id", input.payout_id!)
      .maybeSingle();
    if (error) return { ok: false, message: "Could not load payout." };
    if (!data) return { ok: false, message: "Payout not found." };
    const row = data as Record<string, unknown>;
    return {
      ok: true,
      record: {
        payout_id: row.id,
        state: row.status,
        gross_cents: row.gross_cents,
        commission_cents: row.commission_cents,
        net_cents: row.net_cents,
        order_count: row.order_count,
        payer: await maskedPayer(sb, (row.organizer_user_id as string | null) ?? null),
      },
    };
  }
  const { data, error } = await sb
    .from("orders")
    .select("id, status, total_cents, currency, user_id")
    .eq("id", input.order_id!)
    .maybeSingle();
  if (error) return { ok: false, message: "Could not load order." };
  if (!data) return { ok: false, message: "Order not found." };
  const row = data as Record<string, unknown>;
  return {
    ok: true,
    record: {
      order_id: row.id,
      state: row.status,
      total_cents: row.total_cents,
      currency: row.currency,
      payer: await maskedPayer(sb, (row.user_id as string | null) ?? null),
    },
  };
}

/** Whitelisted result fields only: server payloads may carry provider bodies or bank data. */
function safePaymentResult(action: string, result: unknown): Record<string, unknown> {
  const r = (result ?? {}) as Record<string, unknown>;
  if (action === "retry_webhook") {
    return { ok: r.ok === true, http_status: typeof r.http_status === "number" ? r.http_status : null };
  }
  return { ok: r.ok !== false };
}

export default defineTool({
  name: TOOL_NAME,
  title: "ILWIR Admin: payment & payout actions (preview & confirm)",
  description:
    "Admin-only payment action tool supporting approve_manual, reject_manual, mark_payout, retry_webhook, and retry_fulfilment. Requires reason (>=8 chars) and a two-step preview -> confirm_token handshake. Tokens are bound to the calling admin, expire after 15 minutes and are single-use. Actions are audited.",
  inputSchema: {
    action: z
      .enum(["approve_manual", "reject_manual", "mark_payout", "retry_webhook", "retry_fulfilment"])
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
      .describe("Target order UUID for retry_webhook or retry_fulfilment."),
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
    if (!requestMatchesStaffContext(ctx)) {
      return errorResult(
        "The authenticated MCP identity does not match the active request.",
        "auth_context_mismatch",
      );
    }
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);

    if (input.action === "retry_fulfilment") {
      if (!input.order_id) return errorResult("retry_fulfilment requires order_id.", "invalid_input");
      try {
        const { retryCompetitionFulfilmentForAdmin } = await import("@/lib/order-recovery.server");
        return jsonResult(await retryCompetitionFulfilmentForAdmin({
          order_id: input.order_id, reason: input.reason, confirm_token: input.confirm_token,
        }, guard.userId));
      } catch (error) {
        return errorResult((error as Error).message || "Fulfilment recovery failed.", "payment_action_failed");
      }
    }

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
      webhook_status: input.webhook_status ?? null,
      notes: input.notes ?? null,
      reason: input.reason,
    };

    const fingerprint = fingerprintConfirmState(previewPayload);
    const sb = supabaseServiceRole();

    if (!input.confirm_token) {
      const loaded = await loadPreviewRecord(sb, input);
      if (!loaded.ok) {
        return errorResult(loaded.message, /not found/i.test(loaded.message) ? "not_found" : "invalid_input");
      }
      const confirm_token = issueConfirmToken({
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: targetId,
        fingerprint,
      });
      return jsonResult({
        mode: "preview",
        requires_confirmation: true,
        action: input.action,
        target_id: targetId,
        reason: input.reason,
        preview: { ...previewPayload, record: loaded.record },
        confirm_token,
        next_action:
          "Re-call admin_payments_action with the exact same parameters and confirm_token to execute.",
      });
    }

    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target: targetId, fingerprint }],
    });
    if (!redeemed.ok) {
      return errorResult(
        `Payment action refused (${redeemed.code}). Request a fresh preview before confirming.`,
        redeemed.code,
      );
    }

    const traceId = input.trace_id ?? randomUUID();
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

      // The money action has run from here on; an audit failure must not be reported as failure.
      let auditFailed = false;
      try {
        await logAdminMutation(sb, guard.userId, `payments.${input.action}`, {
          tool: TOOL_NAME,
          table: tableName,
          traceId,
          rowCount: 1,
          patch: previewPayload,
          extra: {
            reason: input.reason,
            target_id: targetId,
          },
        });
      } catch {
        auditFailed = true;
        console.error(`[${TOOL_NAME}] audit write failed after ${input.action} (trace ${traceId})`);
      }

      return jsonResult({
        ok: true,
        mode: "confirmed",
        action: input.action,
        target_id: targetId,
        reason: input.reason,
        trace_id: traceId,
        audit_failed: auditFailed,
        result: safePaymentResult(input.action, result),
      });
    } catch (err: any) {
      return errorResult(
        err?.message || "Payment action failed.",
        "payment_action_failed",
      );
    }
  },
});
