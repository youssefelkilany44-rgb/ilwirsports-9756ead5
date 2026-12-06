/**
 * What the shop owner needs to know before they need a menu.
 *
 * /admin/store opens on an inventory count and a grid of tiles that link to
 * other tiles. Both are useful; neither answers the only question an operator
 * has when they open the shop in the morning, which is "did anything happen,
 * and is anything waiting on me". Orders knows — admin.orders.tsx already
 * computes a "needs action" pill — but it computes it from the page of rows it
 * happens to have loaded, and the store overview never sees it at all.
 *
 * This is the aggregation, kept pure and time-injectable so the thresholds are
 * testable without waiting for a clock. The server function that feeds it lives
 * in store-admin.functions.ts; the SLA it uses is the existing
 * order-fulfilment-sla helper, not a second opinion about lateness.
 */
import { fulfilmentUrgency, AWAITING_DISPATCH } from "@/lib/order-fulfilment-sla";
import { localDateInTz } from "@/lib/time-zone";

/** The shop is in Malaysia. "Today" is Kuala Lumpur's today, not the server's. */
export const STORE_TZ = "Asia/Kuala_Lumpur";

export type StoreOrderRow = {
  id: string;
  status: string;
  total_cents: number | null;
  currency: string | null;
  created_at: string;
  paid_at?: string | null;
  updated_at?: string | null;
  /** orders.payment_mode; sandbox rows are never counted as money (SF09). */
  payment_mode?: string | null;
};

export type StoreToday = {
  /** Local calendar date the figures are for, YYYY-MM-DD in STORE_TZ. */
  date: string;
  currency: string;
  /** Recorded order values, not captured or net money. Null means unverified scope. */
  paidTodayCents: number | null;
  paidWeekCents: number | null;
  moneyBasis: "explicit_live_order_status_value_not_capture";
  ordersPaidToday: number;
  /** Paid and waiting on us to dispatch. */
  awaitingDispatch: number;
  /** Of those, inside the warning window but not late yet. Watch, don't chase. */
  dueSoon: number;
  /** Of those, past the dispatch SLA. This is the number that should sting. */
  late: number;
  /** Started and not paid — abandoned baskets, or a broken payment path. */
  pendingPayment: number;
  /** The provider said no. Repeated failures mean something is wrong upstream. */
  failedPayments: number;
  refundRequests: number;
  /** Sandbox/test orders in the window. Shown for cleanup, never counted as work. */
  sandboxOrders: number;
};

const PAID_STATES = new Set(["paid", "packed", "shipped", "delivered"]);

/**
 * A free claim (T031) is a real completed order but moved no money. It is
 * counted as an order and excluded from every cash figure (FR-D02/T032).
 */
function isFreeOrder(order: StoreOrderRow): boolean {
  return order.payment_mode === "free";
}

/** When the money landed, falling back to the row's own timestamps. */
function settledAt(order: StoreOrderRow): string {
  return order.paid_at || order.updated_at || order.created_at;
}

function daysBetweenLocalDates(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return Number.POSITIVE_INFINITY;
  return Math.round((b - a) / 86_400_000);
}

export function summariseStoreToday(
  orders: StoreOrderRow[],
  now: Date = new Date(),
  currency = "MYR",
): StoreToday {
  const today = localDateInTz(now, STORE_TZ);
  const summary: StoreToday = {
    date: today,
    currency,
    moneyBasis: "explicit_live_order_status_value_not_capture",
    paidTodayCents: 0,
    paidWeekCents: 0,
    ordersPaidToday: 0,
    awaitingDispatch: 0,
    dueSoon: 0,
    late: 0,
    pendingPayment: 0,
    failedPayments: 0,
    refundRequests: 0,
    sandboxOrders: 0,
  };

  for (const order of orders) {
    const status = (order.status ?? "").toLowerCase();
    const cents = order.total_cents;

    // SF09: a sandbox order moved no money. It still shows in the operational
    // counts below (so it can be cleaned up), never in the cash figures.
    // T032: a free claim is a real paid order but NOT revenue — it is counted
    // in `ordersPaidToday` and never in `paidTodayCents`/`paidWeekCents`.
    if (PAID_STATES.has(status) && order.payment_mode !== "sandbox") {
      const settledDate = localDateInTz(new Date(settledAt(order)), STORE_TZ);
      const age = daysBetweenLocalDates(settledDate, today);
      const free = isFreeOrder(order);
      // Only backwards. A row timestamped in the future is a data problem, not
      // revenue, and must not inflate a figure the owner reads as cash.
      if (age === 0 && (free || order.payment_mode === "live")) summary.ordersPaidToday += 1;
      if (!free && age >= 0 && age < 7) {
        const verified = order.payment_mode === "live" && order.currency === currency &&
          typeof cents === "number" && Number.isSafeInteger(cents) && cents > 0;
        const add = (current: number | null): number | null => {
          if (!verified || current === null || cents === null) return null;
          const total = current + cents;
          return Number.isSafeInteger(total) ? total : null;
        };
        if (age === 0) summary.paidTodayCents = add(summary.paidTodayCents);
        summary.paidWeekCents = add(summary.paidWeekCents);
      }
    }

    // A sandbox order is not work. Counting it made "37 past deadline" mostly
    // test rows. It is tallied on its own so it can still be cleaned up.
    if (order.payment_mode === "sandbox") {
      summary.sandboxOrders += 1;
      continue;
    }

    if (AWAITING_DISPATCH.has(status)) {
      summary.awaitingDispatch += 1;
      const urgency = fulfilmentUrgency(
        { status, paid_at: order.paid_at ?? null, created_at: order.created_at },
        now,
      );
      if (urgency.state === "late") summary.late += 1;
      else if (urgency.state === "due_soon") summary.dueSoon += 1;
    }

    if (status === "pending") summary.pendingPayment += 1;
    if (status === "failed") summary.failedPayments += 1;
    if (status === "refund_requested") summary.refundRequests += 1;
  }

  return summary;
}

/** True when there is something a person has to do, rather than just read. */
export function needsAttention(today: StoreToday): boolean {
  return today.late > 0 || today.refundRequests > 0 || today.failedPayments > 0;
}
