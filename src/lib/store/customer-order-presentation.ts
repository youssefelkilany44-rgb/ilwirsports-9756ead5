/**
 * Spec037 A22/A23 — order presentation uses order-owned server status, never
 * guesses captured revenue, provider authorization or resumable checkout URLs.
 */
export type CustomerOrderFact = {
  status?: string | null;
  payment_mode?: string | null;
  member_discount_cents?: number | null;
  currency?: string | null;
};

export function customerPaymentExplanation(
  order: CustomerOrderFact,
  t?: (key: string) => string,
): string {
  const status = String(order.status ?? "");
  if (
    order.payment_mode === "sandbox" &&
    ["paid", "packed", "shipped", "delivered"].includes(status)
  ) {
    return t ? t("hk.payNoteSandbox") : "Sandbox test payment recorded. This is not a real-money charge.";
  }
  if (
    order.payment_mode === "free" &&
    ["paid", "packed", "shipped", "delivered"].includes(status)
  ) {
    return t ? t("hk.payNoteFree") : "Free order confirmed. No payment was charged.";
  }
  switch (status) {
    case "pending":
      return t ? t("hk.payNote.pending") : "Awaiting payment. Order creation is not payment confirmation.";
    case "pending_review":
      return t ? t("hk.payNote.pending_review") : "Payment proof under review. Payment is not yet verified.";
    case "abandoned":
      return t ? t("hk.payNote.abandoned") : "Checkout abandoned. This order does not show a confirmed payment.";
    case "failed":
      return t ? t("hk.payNote.failed") : "Payment failed. This order is not marked paid.";
    case "cancelled":
      return t ? t("hk.payNote.cancelled") : "Order cancelled. No new fulfilment is expected.";
    case "refund_requested":
      return t ? t("hk.payNote.refund_requested") : "Refund requested. Confirmation is still pending.";
    case "refunded":
      return t ? t("hk.payNote.refunded") : "Order refunded. Refer to the receipt for provider details.";
    case "paid":
      return t ? t("hk.payNote.paid") : "Order marked paid. Fulfilment depends on your purchased items.";
    case "packed":
      return t ? t("hk.payNote.packed") : "Order marked paid and packed for dispatch.";
    case "shipped":
      return t ? t("hk.payNote.shipped") : "Order marked shipped. Tracking appears when a physical parcel has a verified reference.";
    case "delivered":
      return t ? t("hk.payNote.delivered") : "Order marked delivered.";
    default:
      return t ? t("hk.payNote.default") : "Order status under review. Ask support for a receipt or payment confirmation.";
  }
}

/**
 * Never show a realised membership-savings banner for abandoned, sandbox,
 * free, unknown-rail, or unverified rows. The existing pricing service still
 * owns arithmetic; we only gate the rows eligible for its calculation.
 */
export function memberSavingsEligibleOrders<T extends CustomerOrderFact>(
  orders: readonly T[],
): T[] {
  const candidates = orders.filter(
    (order) =>
      order.payment_mode === "live" &&
      ["paid", "packed", "shipped", "delivered"].includes(String(order.status ?? "")) &&
      typeof order.member_discount_cents === "number" &&
      Number.isSafeInteger(order.member_discount_cents) &&
      (order.member_discount_cents ?? 0) > 0 &&
      typeof order.currency === "string" &&
      /^[A-Z]{3}$/.test(order.currency),
  );
  const currency = candidates[0]?.currency;
  return candidates.filter((o) => o.currency === currency);
}
