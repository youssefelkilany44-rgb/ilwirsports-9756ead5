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
  pending_review: { label: "Approve & Mark Paid", next: "paid" },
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
