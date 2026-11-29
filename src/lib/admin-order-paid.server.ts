import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * Mark an order paid, tolerating a pre-migration schema without `paid_at`.
 *
 * Migration `20260912120000_orders_paid_at.sql` adds `orders.paid_at`. If the
 * column is not yet present (or PostgREST reports it missing), fall back to a
 * status-only update so the payment and order never silently diverge.
 */
export async function markOrderPaidWithFallback(
  orderId: string,
  paidAtIso: string = new Date().toISOString(),
): Promise<void> {
  const { error } = await supabaseAdmin
    .from("orders")
    .update({ status: "paid", paid_at: paidAtIso } as any)
    .eq("id", orderId);
  if (!error) return;
  const code = String((error as any)?.code ?? "");
  const message = String((error as any)?.message ?? "").toLowerCase();
  const isMissingPaidAt =
    code === "42703" ||
    code === "PGRST204" ||
    message.includes("paid_at") ||
    message.includes("column");
  if (isMissingPaidAt) {
    console.warn(
      "[markOrderPaidWithFallback] 'paid_at' column unavailable, falling back to status update without paid_at:",
      (error as any)?.message,
    );
    const { error: fallbackError } = await supabaseAdmin
      .from("orders")
      .update({ status: "paid" } as any)
      .eq("id", orderId);
    if (fallbackError) {
      throw new Error("Failed to update order status to paid: " + fallbackError.message);
    }
    return;
  }
  throw new Error("Failed to update order status to paid: " + (error as any)?.message);
}

export async function finishManualPaymentApproval(
  payment: {
    order_id: string | null;
    user_id?: string | null;
    amount_cents?: number | null;
    currency?: string | null;
  },
  actorId: string,
) {
  if (!payment.order_id) throw new Error("Payment is not linked to an order");
  const orderId = payment.order_id;
  const updatePaidOrder = (values: { status: "paid"; paid_at?: string }) =>
    supabaseAdmin
      .from("orders")
      // paid_at exists only after the forward migration; generated types lag it.
      .update(values as any)
      .eq("id", orderId)
      .eq("status", "pending_review")
      .select("id, payment_mode")
      .maybeSingle();
  let { data: changed, error: paidError } = await updatePaidOrder({
    status: "paid",
    paid_at: new Date().toISOString(),
  });
  if (paidError && ["42703", "PGRST204"].includes(paidError.code ?? "")) {
    ({ data: changed, error: paidError } = await updatePaidOrder({ status: "paid" }));
  }
  if (paidError) throw new Error(`ORDER_PAYMENT_RECONCILIATION_REQUIRED: ${paidError.message}`);
  if (!changed)
    throw new Error(
      "ORDER_STATUS_CONFLICT: Payment succeeded but order changed; reconcile before fulfilment",
    );

  // Activate bound competition entries (flex_entry / league_entry / tournament_entry)
  // and alert admins if any M5 license-code entitlement entered `awaiting_code` (T015, T104, T113).
  try {
    const { fulfilOrderCompetitionEntitlement, checkAwaitingLicenseCodesAlert } =
      await import("@/lib/order-paid-fulfilment.server");
    await fulfilOrderCompetitionEntitlement(orderId, null, null, actorId);
    await checkAwaitingLicenseCodesAlert(orderId);
  } catch (fulfilErr) {
    console.warn(
      "[finishManualPaymentApproval] post-paid fulfilment check warning",
      (fulfilErr as Error).message,
    );
    if (String((fulfilErr as Error).message ?? "").includes("[competition_entitlement_failed]")) {
      throw fulfilErr;
    }
  }
  // R140: Never record sandbox manual approvals into live store_events revenue funnel.
  const approvedOrderMode = String((changed as any)?.payment_mode ?? "").toLowerCase();
  if (approvedOrderMode !== "sandbox") {
    try {
      const { recordStoreEvent } = await import("@/lib/store-events.server");
      await recordStoreEvent({
        event: "payment_success",
        order_id: payment.order_id,
        user_id: payment.user_id ?? null,
        amount_cents: payment.amount_cents ?? null,
        currency: payment.currency ?? null,
        mode: "live",
        event_id: payment.order_id,
      });
    } catch (e) {
      console.warn("[updatePaymentStatus] store_events(paid) failed", (e as Error).message);
    }
  }
  try {
    const { notifyAdmins } = await import("@/lib/notify-admins.server");
    await notifyAdmins({
      title: "Order paid",
      body: "A manual payment (DuitNow / WhatsApp) was approved. Open the order to fulfil it.",
      url: `/admin/orders/${payment.order_id}`,
      dedupeKey: `admin_store_sale:${payment.order_id}`,
      event: "admin_store_sale",
      source: "admin.approveManualPayment",
      alsoEmail: true,
    });
  } catch (e) {
    console.warn("[updatePaymentStatus] admin alert failed", (e as Error).message);
  }
}
