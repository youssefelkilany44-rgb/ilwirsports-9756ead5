import { z } from "zod";
import { ORDER_STATUSES } from "@/lib/order-transitions";

export const paymentActionInputSchema = z.object({
  action: z.enum([
    "approve_manual",
    "reject_manual",
    "mark_payout",
    "retry_webhook",
    "retry_fulfilment",
  ]),
  reason: z.string().trim().min(8).max(500),
  payment_id: z.string().uuid().optional(),
  payout_id: z.string().uuid().optional(),
  payout_status: z.enum(["paid", "failed"]).optional(),
  payout_reference: z.string().trim().min(2).max(120).optional(),
  failure_reason: z.string().trim().min(3).max(500).optional(),
  order_id: z.string().uuid().optional(),
  webhook_status: z.enum(["completed", "failed"]).optional(),
  notes: z.string().trim().max(500).optional(),
  confirm_token: z.string().max(512).optional(),
  trace_id: z.string().max(120).optional(),
});
export type PaymentActionInput = z.infer<typeof paymentActionInputSchema>;

/**
 * Canonical payouts.functions.ts validator names. Kept as pure mappings for
 * owner repair; the MCP action stays unavailable and does not call either
 * payout mutation until that shared transition has safe concurrency receipts.
 */
export function preparePayoutCommand(input: PaymentActionInput) {
  if ((input.payout_status ?? "paid") === "paid") {
    return {
      kind: "paid" as const,
      data: z
        .object({
          payoutId: z.string().uuid(),
          hitpayPayoutId: z.string().trim().min(1).max(120),
          note: z.string().trim().max(500).optional(),
        })
        .strict()
        .parse({
          payoutId: input.payout_id,
          hitpayPayoutId: input.payout_reference,
          note: input.notes ?? input.reason,
        }),
    };
  }
  return {
    kind: "failed" as const,
    data: z
      .object({
        payoutId: z.string().uuid(),
        reason: z.string().trim().min(3).max(500),
      })
      .strict()
      .parse({ payoutId: input.payout_id, reason: input.failure_reason ?? input.reason }),
  };
}

const uuid = z
  .string()
  .uuid()
  .transform((value) => value.toLowerCase());
const cents = z.number().int().nonnegative().safe();
const currency = z.string().regex(/^[A-Z]{3}$/);
const token = z
  .string()
  .max(512)
  .regex(/^v2\.[A-Za-z0-9_-]{22}\.\d{1,16}\.[A-Za-z0-9_-]{43}\.[a-f0-9]{64}\.[a-f0-9]{64}$/);
const paymentStatus = z.enum(["pending", "succeeded", "failed", "refunded", "pending_review"]);
const provider = z.enum(["stripe", "hitpay", "manual", "duitnow", "whatsapp"]);
const maskedPayer = z
  .string()
  .regex(/^(?:[\s\S])?•••$/u)
  .nullable();

export const approvalPaymentRowSchema = z
  .object({
    id: uuid,
    order_id: uuid,
    amount_cents: cents,
    currency,
    status: paymentStatus,
    user_id: uuid.nullable(),
    provider,
    provider_ref: z.string().nullable(),
  })
  .strict();
export const approvalOrderRowSchema = z
  .object({
    id: uuid,
    status: z.enum(ORDER_STATUSES),
    total_cents: cents,
    currency,
    user_id: uuid.nullable(),
  })
  .strict();
export const approvalRecordSchema = z
  .object({
    payment_id: uuid,
    order_id: uuid,
    amount_cents: cents,
    currency,
    state: paymentStatus,
    provider,
    payer: maskedPayer,
    order: z
      .object({ order_id: uuid, status: z.enum(ORDER_STATUSES), total_cents: cents, currency })
      .strict(),
  })
  .strict()
  .refine(
    (value) => value.order_id.toLowerCase() === value.order.order_id.toLowerCase(),
    "Order identity mismatch",
  );
export const explicitActionAcknowledgementSchema = z.object({ ok: z.literal(true) }).strict();

const approvalPreviewSchema = z
  .object({
    mode: z.literal("preview"),
    requires_confirmation: z.literal(true),
    action: z.literal("approve_manual"),
    target_id: uuid,
    reason: z.string().min(8).max(500),
    preview: z
      .object({
        payment_id: uuid,
        notes: z.string().max(500).nullable(),
        record: approvalRecordSchema,
      })
      .strict(),
    confirm_token: token,
    next_action: z.literal(
      "Re-call admin_payments_action with the same action parameters and confirm_token to execute.",
    ),
  })
  .strict()
  .refine(
    (value) =>
      value.target_id === value.preview.payment_id &&
      value.target_id === value.preview.record.payment_id,
    "Payment identity mismatch",
  );

const approvalConfirmedSchema = z
  .object({
    ok: z.literal(true),
    mode: z.literal("confirmed"),
    action: z.literal("approve_manual"),
    target_id: uuid,
    reason: z.string().min(8).max(500),
    trace_id: z.string().min(1).max(120),
    audit_failed: z.boolean(),
    result: z
      .object({
        ok: z.literal(true),
        payment_id: uuid,
        order_id: uuid,
        payment_status: z.literal("succeeded"),
        order_status: z.literal("paid"),
        amount_cents: cents,
        currency,
        provider: z.enum(["duitnow", "whatsapp"]),
        receipt_basis: z.literal("current_bound_payment_and_order_records"),
        bank_transfer_performed: z.literal(false),
      })
      .strict(),
  })
  .strict()
  .refine((value) => value.target_id === value.result.payment_id, "Payment identity mismatch");

export const recoveryPreviewSchema = z
  .object({
    phase: z.literal("preview"),
    order_id: uuid,
    confirm_token: token.nullable(),
    summary: z
      .object({
        eligible: z.boolean(),
        reason: z.string().min(1).max(500),
        status: z.enum(ORDER_STATUSES),
        binding_kind: z.enum(["flex_entry", "league_entry", "tournament_entry"]).nullable(),
      })
      .strict(),
  })
  .strict()
  .refine(
    (value) => value.summary.eligible === (value.confirm_token !== null),
    "Recovery confirmation mismatch",
  );
export const recoveryCompletedSchema = z
  .object({
    phase: z.literal("completed"),
    order_id: uuid,
    fulfilled: z.boolean(),
    skipped: z.boolean(),
  })
  .strict()
  .refine((value) => value.fulfilled !== value.skipped, "Invalid atomic fulfilment receipt");

export const paymentActionSuccessSchema = z.union([
  approvalPreviewSchema,
  approvalConfirmedSchema,
  z.object({ action: z.literal("retry_fulfilment"), recovery: recoveryPreviewSchema }).strict(),
  z.object({ action: z.literal("retry_fulfilment"), recovery: recoveryCompletedSchema }).strict(),
]);

const errorCode = z.enum([
  "unauthenticated",
  "forbidden",
  "role_check_failed",
  "auth_context_mismatch",
  "invalid_input",
  "not_found",
  "read_failed",
  "read_incomplete",
  "action_unavailable",
  "payment_not_eligible",
  "confirm_token_invalid",
  "confirm_token_stale",
  "confirm_token_expired",
  "confirm_token_used",
  "confirm_token_unavailable",
  "payment_action_unverified",
  "recovery_unavailable",
]);
const MESSAGES: Record<z.infer<typeof errorCode>, string> = {
  unauthenticated: "Sign in as an admin to use this tool.",
  forbidden: "Admin access is required.",
  role_check_failed: "Could not verify admin access.",
  auth_context_mismatch: "The authenticated MCP identity does not match the active request.",
  invalid_input: "Check the required fields for this action before requesting confirmation.",
  not_found: "The requested payment or order was not found.",
  read_failed: "Could not read the current payment and order records.",
  read_incomplete: "The current payment and order records could not be verified.",
  action_unavailable: "This action is temporarily unavailable. No action was attempted.",
  payment_not_eligible:
    "This payment is not eligible for manual approval. No action was attempted.",
  confirm_token_invalid:
    "Confirmation is invalid for this admin, action or target. Request a fresh preview.",
  confirm_token_stale:
    "The approved action or record changed. Review a fresh preview before confirming.",
  confirm_token_expired: "Confirmation expired. Review a fresh preview before confirming.",
  confirm_token_used:
    "Confirmation was already used. Check the current records before requesting another action.",
  confirm_token_unavailable: "Confirmation could not be recorded. No payment action was attempted.",
  payment_action_unverified:
    "The action may already have taken effect. Verify the current payment, order and provider state before retrying.",
  recovery_unavailable:
    "Could not verify this order's recovery preview. No recovery was attempted.",
};
export const paymentActionErrorSchema = z
  .object({
    code: errorCode,
    message: z.string().min(1).max(250),
    outcome: z.enum(["not_attempted", "unverified"]),
    trace_id: z.string().min(1).max(120).nullable(),
  })
  .strict()
  .refine((value) => value.message === MESSAGES[value.code], "Invalid public error message");

export function paymentActionFailure(
  code: unknown,
  outcome: "not_attempted" | "unverified" = "not_attempted",
  traceId: string | null = null,
) {
  const parsed = errorCode.safeParse(code);
  const safeCode =
    outcome === "unverified"
      ? "payment_action_unverified"
      : parsed.success
        ? parsed.data
        : "read_failed";
  const error = paymentActionErrorSchema.parse({
    code: safeCode,
    message: MESSAGES[safeCode],
    outcome,
    trace_id: traceId,
  });
  return {
    content: [{ type: "text" as const, text: `[${error.code}] ${error.message}` }],
    structuredContent: { error },
    isError: true as const,
  };
}

export function paymentActionResult(
  payload: unknown,
  attempted = false,
  traceId: string | null = null,
) {
  const checked = paymentActionSuccessSchema.safeParse(payload);
  if (!checked.success)
    return paymentActionFailure(
      "read_incomplete",
      attempted ? "unverified" : "not_attempted",
      traceId,
    );
  return {
    content: [{ type: "text" as const, text: JSON.stringify(checked.data) }],
    structuredContent: { payment_action: checked.data },
  };
}
