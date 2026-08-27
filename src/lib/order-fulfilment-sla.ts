/**
 * How long an order has been waiting on us, and whether that is now a problem.
 *
 * Modelled on Shopee's "Days to Ship" (DTS): a seller does not see a flat list
 * of statuses, they see a dispatch deadline per order, and missing it counts
 * against the shop and can auto-cancel the order.
 * (seller.shopee.com.my/edu/article/1136)
 *
 * The ILWIR admin showed ten status tabs and a single "2 need action" pill —
 * nothing told the operator which of the paid orders had been sitting for a
 * week. Status answers "where is this order"; it never answers "what do I do
 * first", which is the only question an operator actually has.
 *
 * Pure and time-injectable so the thresholds are testable without waiting.
 */

/** Statuses where the customer has paid and is waiting on us to dispatch. */
export const AWAITING_DISPATCH = new Set(["paid", "packed"]);

/** Hours from payment to dispatch before an order is late. Two working days. */
export const DISPATCH_SLA_HOURS = 48;

/** Hours remaining at which an order starts warning rather than sitting quiet. */
export const DUE_SOON_HOURS = 12;

export type FulfilmentUrgency = {
  /** `none` when the order is not waiting on us at all. */
  state: "none" | "on_time" | "due_soon" | "late";
  /** Whole hours until (positive) or past (negative) the dispatch deadline. */
  hoursRemaining: number;
  /** Short operator-facing label; null when there is nothing to say. */
  label: string | null;
  /** Sort weight — higher is more urgent. Drives the queue order. */
  priority: number;
};

const NOT_WAITING: FulfilmentUrgency = {
  state: "none",
  hoursRemaining: 0,
  label: null,
  priority: 0,
};

function hoursBetween(fromIso: string, now: Date): number | null {
  const t = Date.parse(fromIso);
  if (!Number.isFinite(t)) return null;
  return (now.getTime() - t) / 3_600_000;
}

/**
 * Urgency for one order.
 *
 * `paidAt` is when the money landed; `createdAt` is the fallback for rows that
 * predate payment timestamps. An unparseable date yields `on_time` rather than
 * `late` — a missing timestamp is not evidence of a missed deadline, and
 * flagging every legacy row red would make the signal worthless.
 */
export function fulfilmentUrgency(
  order: { status?: string | null; paid_at?: string | null; created_at?: string | null },
  now: Date = new Date(),
  slaHours: number = DISPATCH_SLA_HOURS,
): FulfilmentUrgency {
  const status = (order.status ?? "").trim().toLowerCase();
  if (!AWAITING_DISPATCH.has(status)) return NOT_WAITING;

  const since = order.paid_at ?? order.created_at ?? null;
  const elapsed = since ? hoursBetween(since, now) : null;
  if (elapsed === null) {
    return { state: "on_time", hoursRemaining: slaHours, label: null, priority: 1 };
  }

  const remaining = Math.round(slaHours - elapsed);
  if (remaining < 0) {
    const lateBy = Math.abs(remaining);
    return {
      state: "late",
      hoursRemaining: remaining,
      label: lateBy >= 48 ? `${Math.floor(lateBy / 24)}d late` : `${lateBy}h late`,
      // Lateness outranks everything, and more late sorts higher.
      priority: 1000 + lateBy,
    };
  }
  if (remaining <= DUE_SOON_HOURS) {
    return {
      state: "due_soon",
      hoursRemaining: remaining,
      label: `Ship within ${remaining}h`,
      priority: 500 + (DUE_SOON_HOURS - remaining),
    };
  }
  return {
    state: "on_time",
    hoursRemaining: remaining,
    label: `${Math.floor(remaining / 24)}d to ship`,
    priority: 1,
  };
}

/**
 * Order the admin queue by what needs doing first, the way Shopee's "To Ship"
 * tab does — late first, then due soon, then everything else newest-first.
 * Stable: equal urgency keeps recency order.
 */
export function sortByUrgency<T extends { status?: string | null; paid_at?: string | null; created_at?: string | null }>(
  orders: T[],
  now: Date = new Date(),
): T[] {
  return orders
    .map((o, i) => ({ o, i, u: fulfilmentUrgency(o, now) }))
    .sort((a, b) => b.u.priority - a.u.priority || a.i - b.i)
    .map((x) => x.o);
}

/** How many orders are past their dispatch deadline. */
export function lateCount(
  orders: Array<{ status?: string | null; paid_at?: string | null; created_at?: string | null }>,
  now: Date = new Date(),
): number {
  return orders.filter((o) => fulfilmentUrgency(o, now).state === "late").length;
}
