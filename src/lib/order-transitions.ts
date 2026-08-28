/**
 * The order state machine, as the SERVER enforces it.
 *
 * `order-status-flow.ts` decides which button an admin sees; its comment claimed
 * "the server (updateOrderStatus) remains the authority". It was not. The
 * handler validated `status: z.string().min(1).max(40)` and wrote it straight
 * through, so the only thing standing between an order and any state was the
 * Postgres enum. Every one of these was accepted:
 *
 *   pending   -> delivered   ship goods that were never paid for
 *   cancelled -> paid        resurrect a cancelled order
 *   refunded  -> paid        un-refund money already returned
 *   delivered -> pending     reopen a closed order and re-trigger notifications
 *
 * None of them is reachable through the admin UI, which is exactly the problem:
 * the UI was the only gate, and a UI is not a boundary. A stale tab, a retried
 * request, a typo'd script or a second admin acting on the same order at the
 * same time all reach the handler directly.
 *
 * Pure, so both the route and the server function read the same graph and it can
 * be tested without a database.
 */

/** Every value of the `order_status` Postgres enum. */
export const ORDER_STATUSES = [
  "pending",
  "pending_review",
  "paid",
  "packed",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
  "refund_requested",
  "failed",
  "abandoned",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === "string" && (ORDER_STATUSES as readonly string[]).includes(value);
}

/**
 * Where an order may go from each state.
 *
 * Money moves forward and reverses; it never un-reverses. `refunded` is
 * terminal because the payment has physically gone back to the customer — a
 * second order is the honest way to sell them the goods again. `cancelled` may
 * still become `refunded` (captured, then cancelled), but nothing else.
 */
const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  // Awaiting the customer's payment. The HitPay webhook drives it forward.
  pending: ["paid", "pending_review", "cancelled", "failed", "abandoned"],
  // A DuitNow transfer whose receipt an admin has to eyeball.
  pending_review: ["paid", "cancelled", "failed"],
  paid: ["packed", "cancelled", "refund_requested", "refunded"],
  packed: ["shipped", "cancelled", "refund_requested", "refunded"],
  // Once it is with the courier it cannot be cancelled, only refunded.
  shipped: ["delivered", "refund_requested", "refunded"],
  delivered: ["refund_requested", "refunded"],
  // Resolving a request either refunds it or puts the order back where it was.
  refund_requested: ["refunded", "paid", "packed", "shipped", "delivered", "cancelled"],
  cancelled: ["refunded"],
  refunded: [],
  failed: ["pending", "cancelled"],
  abandoned: ["pending", "cancelled"],
};

export type TransitionCheck =
  | { ok: true; noop: boolean }
  | { ok: false; reason: string };

/**
 * Is this transition legal?
 *
 * A self-transition is legal and reported as a no-op: the admin screen saves a
 * tracking number by re-sending the order's CURRENT status, so rejecting
 * `shipped -> shipped` would break editing a mistyped tracking number.
 */
export function checkOrderTransition(from: unknown, to: unknown): TransitionCheck {
  if (!isOrderStatus(to)) {
    return { ok: false, reason: `"${String(to)}" is not an order status` };
  }
  if (!isOrderStatus(from)) {
    // Unknown current state: refuse rather than guess. A row whose status the
    // enum does not cover is a data problem, not something to write over.
    return { ok: false, reason: `order is in an unrecognised state ("${String(from)}")` };
  }
  if (from === to) return { ok: true, noop: true };
  if (TRANSITIONS[from].includes(to)) return { ok: true, noop: false };
  return {
    ok: false,
    reason: `cannot move an order from ${from} to ${to}` + explain(from, to),
  };
}

function explain(from: OrderStatus, to: OrderStatus): string {
  if (from === "refunded") {
    return ". A refunded order is closed — the money has gone back to the customer. Create a new order instead.";
  }
  if (from === "cancelled" && to !== "refunded") {
    return ". A cancelled order can only be refunded, never reopened.";
  }
  if (to === "delivered" && (from === "pending" || from === "pending_review")) {
    return ". The order has not been paid for yet.";
  }
  if (from === "shipped" && to === "cancelled") {
    return ". It is already with the courier — refund it instead.";
  }
  const allowed = TRANSITIONS[from];
  return allowed.length
    ? `. From ${from} it can go to: ${allowed.join(", ")}.`
    : `. ${from} is a final state.`;
}

/** Statuses an order can still reach from here, for building admin controls. */
export function allowedNextStatuses(from: unknown): readonly OrderStatus[] {
  return isOrderStatus(from) ? TRANSITIONS[from] : [];
}

/** Nothing further happens to an order in one of these. */
export function isTerminalOrderStatus(status: unknown): boolean {
  return isOrderStatus(status) && TRANSITIONS[status].length === 0;
}
