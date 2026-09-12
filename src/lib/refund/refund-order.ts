import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { updatePaymentStatus } from "@/lib/admin.functions";
import type { PaymentRow, RefundRailId } from "./rail";
import { getRefundAdapter } from "./adapters";
import { orderPaymentMode } from "@/lib/payment-mode";
import type { HitpayMode } from "@/lib/hitpay-mode";

/**
 * The refund must go back through the environment the money came in on.
 * Resolved from the ORDER row, never from ambient HITPAY_MODE and never from
 * the caller. `unknown` (rows predating orders.payment_mode) fails closed:
 * guessing sends either a live payment id to the sandbox API or a sandbox id
 * with live credentials.
 */
export async function resolveOrderRefundMode(
  admin: any,
  orderId: string,
): Promise<HitpayMode> {
  const { data: order, error } = await admin
    .from("orders")
    .select("id, payment_mode")
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw new Error(`REFUND_ORDER_LOOKUP_FAILED: ${error.message}`);
  if (!order) throw new Error(`REFUND_ORDER_NOT_FOUND: no order "${orderId}".`);
  const mode = orderPaymentMode(order as { payment_mode?: string | null });
  if (mode === "unknown") {
    throw new Error(
      `REFUND_MODE_UNKNOWN: order "${orderId}" has no recorded payment environment. Refund it through the provider dashboard and record it manually rather than guessing sandbox or live.`,
    );
  }
  return mode;
}

export interface RefundOrderInput {
  orderId: string;
  amount?: number;
  idempotencyKey: string;
  reason?: string;
  restock?: boolean;
  rail?: never; // Negative control: rail passed by caller must be rejected
  [key: string]: unknown;
}

export interface RefundOrderResult {
  status: "refunded" | "UNVERIFIED" | "processing" | "failed";
  providerRef: string | null;
  railId: RefundRailId;
  amount: number;
  alreadyApplied: boolean;
}

/**
 * Server-side Admin Authorization Gate (FR-044, S-R05)
 * Refuses non-admin callers server-side.
 */
export async function assertRefundAdmin(supabase: any, userId: string): Promise<void> {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (error) {
    throw new Error(`AUTH_CHECK_FAILED: ${error.message}`);
  }
  if (!data) {
    throw new Error("FORBIDDEN_NOT_ADMIN: Only administrators can execute refunds.");
  }
}

/**
 * Core refund execution logic.
 * Resolves rail from the order's payment row, checks idempotency ledger
 * (with key-to-payload binding), enforces the cumulative refund cap across
 * partial refunds, dispatches to adapter, persists providerRef, and settles:
 * full cumulative refunds delegate effects to updatePaymentStatus, while
 * partial refunds leave payment status and inventory untouched and write a
 * durable admin_partial_refund audit row instead.
 */
export async function executeRefundOrder(
  input: RefundOrderInput,
  context: { supabase: any; userId: string },
): Promise<RefundOrderResult> {
  const { supabase, userId } = context;

  // 1. Enforce Admin Authorization server-side (S-R05)
  await assertRefundAdmin(supabase, userId);

  // 2. Reject caller-supplied rail (S-R04 negative control)
  if ("rail" in input && (input as any).rail !== undefined) {
    throw new Error(
      "INVALID_ARGUMENT: Caller cannot specify 'rail'. Rail is resolved strictly from the order's payment row.",
    );
  }

  if (!input.idempotencyKey || !input.idempotencyKey.trim()) {
    throw new Error("INVALID_ARGUMENT: idempotencyKey is required for refund execution.");
  }

  // 3. Check idempotency ledger (FR-046). A read failure here means the ledger
  // is unreachable — refuse rather than call the provider unprotected.
  const { data: existing, error: ledgerReadErr } = await (supabaseAdmin as any)
    .from("refund_requests")
    .select("*")
    .eq("idempotency_key", input.idempotencyKey)
    .maybeSingle();

  if (ledgerReadErr) {
    throw new Error(
      `REFUND_LEDGER_UNAVAILABLE: cannot read the refund ledger (${ledgerReadErr.message}). Refusing to call the provider without exactly-once protection.`,
    );
  }

  // 3b. Cumulative refund ledger: all non-failed refund attempts for this
  // order. A single settled row must NOT block later partial refunds; the
  // cap is enforced on the cumulative refunded total instead (see step 5).
  const { data: pastRefunds, error: pastErr } = await (supabaseAdmin as any)
    .from("refund_requests")
    .select("id, idempotency_key, amount_cents, status")
    .eq("order_id", input.orderId)
    .in("status", ["refunded", "processing"]);

  if (pastErr) {
    throw new Error(`REFUND_LEDGER_UNAVAILABLE: ${pastErr.message}`);
  }

  // 4. Resolve payment row from orderId (never from caller)
  const { data: paymentRow, error: pErr } = await (supabaseAdmin.from("payments") as any)
    .select("*")
    .eq("order_id", input.orderId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (pErr || !paymentRow) {
    throw new Error(`ORDER_PAYMENT_NOT_FOUND: No payment row found for order "${input.orderId}".`);
  }

  // 5. Validate amount
  const totalCaptured = paymentRow.amount_cents ?? 0;
  const refundAmount = input.amount !== undefined ? input.amount : totalCaptured;

  if (existing) {
    // Idempotency key parameter binding: a replay must describe the exact
    // same (order, amount) that was previously executed. A key reused with
    // different parameters is rejected, never silently absorbed.
    if (existing.order_id !== input.orderId || existing.amount_cents !== refundAmount) {
      throw new Error(
        "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD: The idempotency key has already been used with different order or amount parameters.",
      );
    }
    return {
      status: existing.status as any,
      providerRef: existing.provider_ref,
      railId: existing.rail_id as RefundRailId,
      amount: existing.amount_cents,
      alreadyApplied: true,
    };
  }

  // Concurrency guard: another refund for this order is still in flight.
  // (A row carrying this request's own key already returned above, so any
  // processing row here belongs to a different key.)
  const inFlight = (pastRefunds ?? []).find(
    (r: any) => r.status === "processing" && r.idempotency_key !== input.idempotencyKey,
  );
  if (inFlight) {
    throw new Error(
      "REFUND_ALREADY_IN_FLIGHT: Another refund for this order is currently processing. Retry shortly.",
    );
  }

  const totalRefundedSoFar = (pastRefunds ?? [])
    .filter((r: any) => r.status === "refunded")
    .reduce((sum: number, r: any) => sum + (r.amount_cents || 0), 0);

  if (refundAmount <= 0) {
    throw new Error("INVALID_AMOUNT: Refund amount must be greater than zero.");
  }
  if (refundAmount > totalCaptured) {
    throw new Error(
      `INVALID_AMOUNT: Refund amount (${refundAmount}) exceeds total captured amount (${totalCaptured}).`,
    );
  }
  if (totalRefundedSoFar + refundAmount > totalCaptured) {
    throw new Error(
      `INVALID_AMOUNT: Cumulative refund amount (${totalRefundedSoFar + refundAmount}) exceeds total captured amount (${totalCaptured}). Available to refund: ${Math.max(0, totalCaptured - totalRefundedSoFar)} cents.`,
    );
  }
  const isFullyRefunded = totalRefundedSoFar + refundAmount >= totalCaptured;

  // 6. Resolve rail from payment row
  let railId: RefundRailId;
  // Live rows carry `provider`; legacy/test rows carry `payment_method`.
  const method = String(paymentRow.payment_method || paymentRow.provider || "").toLowerCase();
  if (method === "duitnow" || method === "manual_duitnow" || method === "manual") {
    railId = "manual-duitnow";
  } else if (
    paymentRow.hitpay_payment_id ||
    paymentRow.provider_ref ||
    method === "hitpay" ||
    method === "card"
  ) {
    railId = "hitpay-online";
  } else {
    railId = "hitpay-online";
  }

  // 6b. Resolve the payment environment BEFORE claiming the idempotency key,
  // so an unrefundable (unknown-mode) order does not burn the key on a stuck
  // "processing" row.
  const refundMode =
    railId === "hitpay-online" ? await resolveOrderRefundMode(supabaseAdmin, input.orderId) : null;

  // 7. Claim the idempotency key BEFORE contacting the provider. The UNIQUE
  // constraint is the exactly-once guarantee; a failed insert means another
  // request already owns this refund, so we must not call the provider.
  const { error: claimErr } = await (supabaseAdmin as any).from("refund_requests").insert({
    order_id: input.orderId,
    idempotency_key: input.idempotencyKey,
    rail_id: railId,
    amount_cents: refundAmount,
    reason: input.reason ?? null,
    status: "processing",
  });

  if (claimErr) {
    throw new Error(
      `REFUND_ALREADY_IN_FLIGHT: could not claim refund key "${input.idempotencyKey}" (${claimErr.message}). No provider call was made.`,
    );
  }

  // 8. Dispatch to rail adapter, bound to the order's own payment environment
  const adapter =
    railId === "hitpay-online" && refundMode
      ? getRefundAdapter(railId, { mode: refundMode })
      : getRefundAdapter(railId);
  let adapterResult: { providerRef: string; amount: number };
  try {
    adapterResult = await adapter.refund(paymentRow as PaymentRow, refundAmount, input.idempotencyKey);
  } catch (err: any) {
    await (supabaseAdmin as any)
      .from("refund_requests")
      .update({
        status: "failed",
        response_payload: { error: err.message },
        updated_at: new Date().toISOString(),
      })
      .eq("idempotency_key", input.idempotencyKey);
    throw err;
  }

  // 9. Status verification: no providerRef means UNVERIFIED, never refunded (FR-047, S-R12).
  // The provider must also confirm the exact requested amount: a missing,
  // non-positive, or mismatched amount is UNVERIFIED, never refunded.
  const hasProviderRef = Boolean(adapterResult.providerRef && adapterResult.providerRef.trim().length > 0);
  const amountVerified =
    typeof adapterResult.amount === "number" &&
    adapterResult.amount > 0 &&
    adapterResult.amount === refundAmount;
  const finalStatus = hasProviderRef && amountVerified ? "refunded" : "UNVERIFIED";

  // 10. Persist provider reference in ledger
  await (supabaseAdmin as any)
    .from("refund_requests")
    .update({
      status: finalStatus,
      provider_ref: adapterResult.providerRef || null,
      updated_at: new Date().toISOString(),
    })
    .eq("idempotency_key", input.idempotencyKey);

  // 11. Settlement policy: only a FULL cumulative refund flips the payment
  // and order to "refunded" (with opt-in restock). A partial refund must NOT
  // touch the payment status and must NOT auto-restock; it is recorded as a
  // durable audit row instead.
  if (finalStatus === "refunded") {
    if (isFullyRefunded) {
      await (updatePaymentStatus as any).handler({
        data: {
          id: paymentRow.id,
          status: "refunded",
          provider_ref: adapterResult.providerRef,
          restock: input.restock === true,
        },
        context: { supabase, userId },
      });
    } else {
      const { logPaymentAudit } = await import("@/lib/payment-audit.server");
      await logPaymentAudit({
        payment_id: paymentRow.id,
        actor_id: userId,
        action: "admin_partial_refund",
        previous_status: paymentRow.status,
        new_status: paymentRow.status,
        reason: `Partial refund of ${refundAmount} cents processed (cumulative: ${totalRefundedSoFar + refundAmount}/${totalCaptured}). Provider ref: ${adapterResult.providerRef}`,
      });
    }
  }

  return {
    status: finalStatus,
    providerRef: adapterResult.providerRef || null,
    railId,
    amount: refundAmount,
    alreadyApplied: false,
  };
}

/**
 * Server Function wrapper for refundOrder (FR-044)
 */
export const refundOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z
      .object({
        orderId: z.string().uuid(),
        amount: z.number().int().positive().optional(),
        idempotencyKey: z.string().min(3).max(120),
        reason: z.string().max(300).optional(),
        restock: z.boolean().optional(),
      })
      .passthrough()
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    return executeRefundOrder(data as RefundOrderInput, context);
  });
