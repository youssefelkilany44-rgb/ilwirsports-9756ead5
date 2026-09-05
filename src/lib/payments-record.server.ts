import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { resolveHitpayMode } from "@/lib/hitpay-mode";

/**
 * Recording a payment attempt must never be silent.
 *
 * Measured 2026-09-05: the `payments` table holds 14 rows for 48 orders and
 * stops dead at 2026-08-27. Every order from 2026-09-02 and 2026-09-03 reached
 * HitPay, was paid, and produced a signature-valid webhook - with no local
 * payment row at all. The cause was the same one-line shape that broke webhook
 * fulfilment: `await supabase.from("payments").insert({...})` with the `error`
 * never destructured, so a rejected insert was indistinguishable from a
 * successful one and checkout carried on sending the customer off to pay.
 *
 * Two deliberate choices here:
 *
 * 1. It writes through `supabaseAdmin`. The row is server-authored on behalf of
 *    a customer, so it should never depend on that customer holding an INSERT
 *    grant. The signed-in store path previously used the request-scoped client,
 *    which put a bookkeeping row behind the customer's own RLS.
 *
 * 2. It does NOT throw. A missing payments row is a reconciliation hole, not a
 *    reason to stop someone paying: the webhook matches the order by
 *    `reference_number`, so fulfilment survives without it. Blocking checkout to
 *    protect a bookkeeping row would turn a quiet problem into a loud one for
 *    the customer, which is the wrong trade. The caller gets the reason back and
 *    the failure is audited, so it is visible without being fatal.
 */

export type PaymentProvider = "hitpay" | "manual" | (string & {});

export interface PendingPaymentInput {
  orderId: string;
  userId: string | null;
  provider: PaymentProvider;
  providerRef: string;
  amountCents: number;
  currency: string;
}

export interface PendingPaymentResult {
  recorded: boolean;
  reason?: string;
}

/**
 * The mode a money row should carry. A sandbox payment is not revenue, and
 * writing it as `live` silently inflates every figure the owner reads.
 */
export function paymentLedgerMode(): "live" | "preview" {
  return resolveHitpayMode() === "sandbox" ? "preview" : "live";
}

export async function recordPendingPayment(
  input: PendingPaymentInput,
): Promise<PendingPaymentResult> {
  const { data, error } = await supabaseAdmin
    .from("payments")
    .insert({
      user_id: input.userId,
      order_id: input.orderId,
      provider: input.provider,
      amount_cents: input.amountCents,
      currency: input.currency,
      status: "pending",
      provider_ref: input.providerRef,
    } as any)
    .select("id")
    .maybeSingle();

  if (!error && data) return { recorded: true };

  const reason = error
    ? `${error.code ?? "error"}: ${error.message}`
    : "insert returned no row";

  console.error(
    `[payments] could not record ${input.provider} attempt for order ${input.orderId}: ${reason}`,
  );

  // Audited rather than thrown. The customer still gets to pay; the owner still
  // gets to see that the ledger is missing a row and why.
  try {
    await supabaseAdmin.from("payment_audit_logs").insert({
      payment_id: input.providerRef,
      actor_id: input.userId,
      action: "checkout_payment_row_not_recorded",
      previous_status: null,
      new_status: "pending",
      reason: `order ${input.orderId}: ${reason}`,
    } as any);
  } catch (e) {
    console.warn("[payments] audit insert failed:", (e as Error).message);
  }

  return { recorded: false, reason };
}
