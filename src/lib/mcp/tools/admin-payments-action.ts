import { defineTool } from "@lovable.dev/mcp-js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { approveManualPayment } from "@/lib/admin.functions";
import { assertManualPaymentApproval } from "@/lib/admin-payment-status.server";
import { requireAdmin, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { requestMatchesStaffContext } from "./_admin-pulse";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";
import {
  approvalOrderRowSchema,
  approvalPaymentRowSchema,
  approvalRecordSchema,
  explicitActionAcknowledgementSchema,
  paymentActionFailure,
  paymentActionInputSchema,
  paymentActionResult,
  paymentActionSuccessSchema,
  recoveryCompletedSchema,
  recoveryPreviewSchema,
} from "../payment-action-contracts.server";

const TOOL_NAME = "admin_payments_action";
type Sb = ReturnType<typeof supabaseServiceRole>;
type ApprovalState = {
  payment: z.infer<typeof approvalPaymentRowSchema>;
  order: z.infer<typeof approvalOrderRowSchema>;
  record: z.infer<typeof approvalRecordSchema>;
};

async function loadApprovalState(
  sb: Sb,
  paymentId: string,
  includePayer: boolean,
): Promise<
  | { ok: true; state: ApprovalState }
  | { ok: false; code: "read_failed" | "not_found" | "read_incomplete" }
> {
  const paymentResult = await sb
    .from("payments")
    .select("id,order_id,amount_cents,currency,status,user_id,provider,provider_ref")
    .eq("id", paymentId)
    .maybeSingle();
  if (paymentResult.error !== null) return { ok: false, code: "read_failed" };
  if (paymentResult.data === null) return { ok: false, code: "not_found" };
  const payment = approvalPaymentRowSchema.safeParse(paymentResult.data);
  if (!payment.success || payment.data.id.toLowerCase() !== paymentId.toLowerCase())
    return { ok: false, code: "read_incomplete" };
  const orderResult = await sb
    .from("orders")
    .select("id,status,total_cents,currency,user_id")
    .eq("id", payment.data.order_id)
    .maybeSingle();
  if (orderResult.error !== null) return { ok: false, code: "read_failed" };
  if (orderResult.data === null) return { ok: false, code: "not_found" };
  const order = approvalOrderRowSchema.safeParse(orderResult.data);
  if (!order.success || order.data.id.toLowerCase() !== payment.data.order_id.toLowerCase())
    return { ok: false, code: "read_incomplete" };
  let payer: string | null = null;
  if (includePayer && payment.data.user_id) {
    const profileResult = await sb
      .from("profiles")
      .select("id,display_name")
      .eq("id", payment.data.user_id)
      .maybeSingle();
    if (profileResult.error !== null) return { ok: false, code: "read_failed" };
    if (profileResult.data !== null) {
      const profile = z
        .object({ id: z.string().uuid(), display_name: z.string().nullable() })
        .strict()
        .safeParse(profileResult.data);
      if (!profile.success || profile.data.id.toLowerCase() !== payment.data.user_id.toLowerCase())
        return { ok: false, code: "read_incomplete" };
      const name = profile.data.display_name?.trim() ?? "";
      payer = name ? `${Array.from(name)[0]}•••` : "•••";
    } else payer = "•••";
  }
  const record = approvalRecordSchema.parse({
    payment_id: payment.data.id,
    order_id: order.data.id,
    amount_cents: payment.data.amount_cents,
    currency: payment.data.currency,
    state: payment.data.status,
    provider: payment.data.provider,
    payer,
    order: {
      order_id: order.data.id,
      status: order.data.status,
      total_cents: order.data.total_cents,
      currency: order.data.currency,
    },
  });
  return { ok: true, state: { payment: payment.data, order: order.data, record } };
}

/** Display names never bind money approval; verified payment/order facts do. */
function intentFacts(state: ApprovalState) {
  return { payment: state.payment, order: state.order };
}
function approvalEligible(state: ApprovalState): boolean {
  if (state.payment.user_id !== state.order.user_id) return false;
  const fresh =
    state.payment.status === "pending_review" && state.order.status === "pending_review";
  const reconciliation =
    state.payment.status === "succeeded" && ["pending_review", "paid"].includes(state.order.status);
  if (!fresh && !reconciliation) return false;
  try {
    // The shared service uses this same pure predicate for fresh approvals and
    // its bounded succeeded-payment retry branch. These copies are validation
    // inputs only; the real service still owns status CAS and every side effect.
    assertManualPaymentApproval(
      { ...state.payment, status: "pending_review" },
      { ...state.order, status: "pending_review" },
    );
    return true;
  } catch {
    return false;
  }
}
function unchangedFinancialIdentity(before: ApprovalState, after: ApprovalState): boolean {
  const stripStatuses = (state: ApprovalState) => ({
    payment: { ...state.payment, status: null },
    order: { ...state.order, status: null },
  });
  return (
    fingerprintConfirmState(stripStatuses(before)) === fingerprintConfirmState(stripStatuses(after))
  );
}

export default defineTool({
  name: TOOL_NAME,
  title: "ILWIR Admin: verified payment actions (preview and confirm)",
  description:
    "Admin only. Currently supports approve_manual and retry_fulfilment using their shared payment/recovery services. Preview first, then confirm with the returned actor-bound, single-use token within 15 minutes. Approval confirms the bound payment and order records, not a bank transfer. reject_manual, mark_payout and retry_webhook are temporarily unavailable and perform no preview or mutation. An unverified outcome requires reconciliation before any retry.",
  inputSchema: paymentActionInputSchema.shape,
  outputSchema: { payment_action: paymentActionSuccessSchema },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async (rawInput, ctx) => {
    let attempted = false;
    let traceId: string | null = null;
    try {
      const parsed = paymentActionInputSchema.safeParse(rawInput);
      if (!parsed.success) return paymentActionFailure("invalid_input");
      const input = parsed.data;
      if (!requestMatchesStaffContext(ctx)) return paymentActionFailure("auth_context_mismatch");
      const guard = await requireAdmin(ctx);
      if (guard.ok !== true) return paymentActionFailure(guard.code);

      // Their shared services lack guarded terminal transitions / verified
      // provider recovery. Never spend confirmation or invoke those writes.
      if (["reject_manual", "mark_payout", "retry_webhook"].includes(input.action)) {
        return paymentActionFailure("action_unavailable");
      }

      if (input.action === "retry_fulfilment") {
        const command = z
          .object({
            order_id: z.string().uuid(),
            reason: z.string().trim().min(8).max(500),
            confirm_token: z.string().trim().min(16).max(512).optional(),
          })
          .strict()
          .safeParse({
            order_id: input.order_id,
            reason: input.reason,
            confirm_token: input.confirm_token,
          });
        if (!command.success) return paymentActionFailure("invalid_input");
        // The canonical recovery service owns its token namespace, preview
        // binding, audit and atomic fulfilment. Do not redeem an adapter token.
        const { retryCompetitionFulfilmentForAdmin } = await import("@/lib/order-recovery.server");
        attempted = command.data.confirm_token !== undefined;
        traceId = attempted ? input.trace_id?.trim() || randomUUID() : null;
        const result = await retryCompetitionFulfilmentForAdmin(command.data, guard.userId);
        const checked = (attempted ? recoveryCompletedSchema : recoveryPreviewSchema).safeParse(
          result,
        );
        if (
          !checked.success ||
          checked.data.order_id.toLowerCase() !== command.data.order_id.toLowerCase()
        ) {
          return paymentActionFailure(
            attempted ? "payment_action_unverified" : "recovery_unavailable",
            attempted ? "unverified" : "not_attempted",
            traceId,
          );
        }
        return paymentActionResult(
          { action: "retry_fulfilment", recovery: checked.data },
          attempted,
          traceId,
        );
      }

      const command = z
        .object({ payment_id: z.string().uuid() })
        .strict()
        .safeParse({ payment_id: input.payment_id });
      if (!command.success) return paymentActionFailure("invalid_input");
      const targetId = command.data.payment_id.toLowerCase();
      const sb = supabaseServiceRole();
      const loaded = await loadApprovalState(sb, targetId, true);
      if (!loaded.ok) return paymentActionFailure(loaded.code);
      if (!approvalEligible(loaded.state)) return paymentActionFailure("payment_not_eligible");
      const fingerprint = fingerprintConfirmState({
        action: "approve_manual",
        payment_id: targetId,
        reason: input.reason,
        notes: input.notes ?? null,
        state: intentFacts(loaded.state),
      });
      if (!input.confirm_token) {
        const confirmToken = issueConfirmToken({
          actorId: guard.userId,
          tool: TOOL_NAME,
          target: targetId,
          fingerprint,
        });
        return paymentActionResult({
          mode: "preview",
          requires_confirmation: true,
          action: "approve_manual",
          target_id: targetId,
          reason: input.reason,
          preview: {
            payment_id: targetId,
            notes: input.notes ?? null,
            record: loaded.state.record,
          },
          confirm_token: confirmToken,
          next_action:
            "Re-call admin_payments_action with the same action parameters and confirm_token to execute.",
        });
      }
      const redeemed = await redeemConfirmTokens(sb, {
        actorId: guard.userId,
        tool: TOOL_NAME,
        entries: [{ token: input.confirm_token, target: targetId, fingerprint }],
      });
      if (redeemed.ok !== true) return paymentActionFailure(redeemed.code);

      traceId = input.trace_id?.trim() || randomUUID();
      attempted = true;
      const receipt = await approveManualPayment({ data: command.data });
      if (!explicitActionAcknowledgementSchema.safeParse(receipt).success)
        return paymentActionFailure("payment_action_unverified", "unverified", traceId);
      const after = await loadApprovalState(sb, targetId, false);
      if (
        !after.ok ||
        !approvalEligible(after.state) ||
        !unchangedFinancialIdentity(loaded.state, after.state) ||
        after.state.payment.status !== "succeeded" ||
        after.state.order.status !== "paid"
      ) {
        return paymentActionFailure("payment_action_unverified", "unverified", traceId);
      }
      let auditFailed = false;
      try {
        await logAdminMutation(sb, guard.userId, "payments.approve_manual", {
          tool: TOOL_NAME,
          table: "payments",
          traceId,
          rowCount: 1,
          patch: {
            action: input.action,
            payment_id: targetId,
            reason: input.reason,
            notes: input.notes ?? null,
          },
          extra: { reason: input.reason, target_id: targetId },
        });
      } catch {
        auditFailed = true;
      }
      return paymentActionResult(
        {
          ok: true,
          mode: "confirmed",
          action: "approve_manual",
          target_id: targetId,
          reason: input.reason,
          trace_id: traceId,
          audit_failed: auditFailed,
          result: {
            ok: true,
            payment_id: targetId,
            order_id: after.state.order.id,
            payment_status: "succeeded",
            order_status: "paid",
            amount_cents: after.state.payment.amount_cents,
            currency: after.state.payment.currency,
            provider: after.state.payment.provider,
            receipt_basis: "current_bound_payment_and_order_records",
            bank_transfer_performed: false,
          },
        },
        true,
        traceId,
      );
    } catch {
      return paymentActionFailure(
        attempted ? "payment_action_unverified" : "read_failed",
        attempted ? "unverified" : "not_attempted",
        traceId,
      );
    }
  },
});
