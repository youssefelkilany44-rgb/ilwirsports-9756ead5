/**
 * Pure order-fulfilment state machine for the admin Orders hub.
 *
 * Defines the single "advance" action an admin takes from each status, plus
 * which statuses can still be cancelled. Kept pure so the stepper's transition
 * logic is unit-testable without rendering the route or mocking Supabase. The
 * server (updateOrderStatus) remains the authority — it audits, notifies, and
 * emails; this only decides which button to show.
 */
export type OrderAction = {
  /** Button label shown to the admin. */
  label: string;
  /** Status the order moves to. */
  next: string;
  /** Ship transitions collect a courier + tracking number first. */
  needsTracking?: boolean;
};

const ADVANCE: Record<string, OrderAction> = {
  paid: { label: "Mark Packed", next: "packed" },
  packed: { label: "Ship Order", next: "shipped", needsTracking: true },
  shipped: { label: "Mark Delivered", next: "delivered" },
};

/** The next forward action for a status, or null at a terminal/uncontrolled state. */
export function nextOrderAction(status: string | null | undefined): OrderAction | null {
  if (!status) return null;
  return ADVANCE[status] ?? null;
}

/** Statuses still open enough to cancel (not shipped/delivered/refunded/cancelled). */
export const CANCELLABLE_STATUSES = new Set(["pending", "pending_review", "paid", "packed"]);

export function canCancelOrder(status: string | null | undefined): boolean {
  return !!status && CANCELLABLE_STATUSES.has(status);
}

/**
 * Why an order shows no forward action.
 *
 * A `pending` order has no advance step by design — it is waiting on the
 * customer's payment, and the HitPay webhook moves it to `paid`. But the admin
 * list rendered that as a card whose only control was a red Cancel button, with
 * nothing saying what it was waiting for. An operator reading 23 of those in a
 * row cannot tell a stuck order from a working one, so the safest-looking
 * action is the destructive one.
 *
 * Returns null when a forward action exists (the button speaks for itself).
 */
export function orderWaitingReason(status: string | null | undefined): string | null {
  if (!status) return null;
  if (nextOrderAction(status)) return null;
  switch (status) {
    case "pending":
      return "Waiting for the customer to pay. Moves to Paid automatically when HitPay confirms — no action needed unless the customer says they already paid.";
    case "pending_review":
      return "Payment proof awaiting review. Open the order or Payments to verify the DuitNow or WhatsApp payment before approving.";
    case "shipped":
      return "With the courier. Mark Delivered once tracking shows it arrived.";
    case "delivered":
      return "Complete. Nothing further to do.";
    case "cancelled":
      return "Cancelled. Stock is returned only if the merchant chose Restock when cancelling.";
    case "refunded":
      return "Refunded. The payment was returned to the customer.";
    case "refund_requested":
      return "The customer asked for a refund. Handle it in HitPay, then mark this order Refunded.";
    case "failed":
      return "Payment failed — the rail said no. Check the Health tab before asking the customer to pay again.";
    case "abandoned":
      return "Expired unpaid — the hold was released and the stock returned. Nothing to fulfil; the customer can order again.";
    default:
      return null;
  }
}
