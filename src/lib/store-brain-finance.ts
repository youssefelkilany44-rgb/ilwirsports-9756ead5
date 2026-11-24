import {
  calculateStoreAnalyticsRevenue,
  getStoreAnalyticsRefundUnknownMessage,
  type StoreAnalyticsOrder,
  type StoreAnalyticsRefund,
  type StoreAnalyticsPayment,
} from "./store-analytics-revenue";
export type BrainOrder = StoreAnalyticsOrder & { currency: string | null };
export type BrainFinanceRow = {
  currency: string;
  grossCents: number | null;
  refundCents: number | null;
  netCents: number | null;
  previousNetCents: number | null;
  netDeltaPct: number | null;
  paidOrders: number | null;
  aovCents: number | null;
  repeatAccountBuyers: number | null;
  accountBuyers: number | null;
  returningAccountBuyers: number | null;
  returningRate: number | null;
  state: "reconciled" | "unavailable";
  reason: string | null;
};
const currencyOf = (order: BrainOrder) => order.currency?.trim().toUpperCase() || "UNKNOWN";
const excludedMode = (order: BrainOrder) =>
  order.payment_mode === "sandbox" || order.payment_mode === "free";

/** Counts describe the complete order-creation cohorts, never provider delivery. */
export function brainFinanceCohortHealth(current: BrainOrder[], previous: BrainOrder[]) {
  const all = [...current, ...previous];
  return {
    currentOrders: current.length,
    previousOrders: previous.length,
    explicitLiveOrders: all.filter((order) => order.payment_mode === "live").length,
    excludedSandboxOrders: all.filter((order) => order.payment_mode === "sandbox").length,
    excludedFreeOrders: all.filter((order) => order.payment_mode === "free").length,
    unknownModeOrders: all.filter((order) => !excludedMode(order) && order.payment_mode !== "live").length,
    unknownCurrencyOrders: all.filter((order) => !excludedMode(order) && !/^[A-Z]{3}$/.test(currencyOf(order))).length,
  };
}

export function summarizeBrainFinance(
  current: BrainOrder[],
  previous: BrainOrder[],
  refunds: StoreAnalyticsRefund[],
  payments: StoreAnalyticsPayment[],
): BrainFinanceRow[] {
  // Preserve unknown original modes as an explicit reconciliation problem.
  // A capture alone cannot prove whether a historical transaction was live.
  const all = [...current, ...previous].filter((order) => !excludedMode(order));
  const currencies = [...new Set(all.map(currencyOf))].sort();
  const idCounts = new Map<string, number>();
  for (const order of all) {
    if (order.id) idCounts.set(order.id, (idCounts.get(order.id) ?? 0) + 1);
  }
  // An exact empty source has no currency. Do not invent an MYR zero bucket.
  return currencies.map((currency) => {
    const matches = (order: BrainOrder) => !excludedMode(order) && currencyOf(order) === currency;
    const curr = current.filter(matches), prev = previous.filter(matches);
    const cohort = [...curr, ...prev];
    const unknownMode = cohort.some((order) => order.payment_mode !== "live");
    const invalid =
      !/^[A-Z]{3}$/.test(currency) ||
      cohort.some((order) => !order.id || idCounts.get(order.id) !== 1);
    const liveCurrent = curr.filter((order) => order.payment_mode === "live");
    const livePrevious = prev.filter((order) => order.payment_mode === "live");
    const ids = new Set([...liveCurrent, ...livePrevious].map((order) => order.id));
    const result = calculateStoreAnalyticsRevenue(
      liveCurrent,
      livePrevious,
      refunds.filter((refund) => ids.has(refund.order_id)),
      payments.filter((payment) => ids.has(payment.order_id)),
    );
    const issue = getStoreAnalyticsRefundUnknownMessage(result);
    if (unknownMode || issue || invalid) {
      return {
        currency,
        grossCents: null,
        refundCents: null,
        netCents: null,
        previousNetCents: null,
        netDeltaPct: null,
        paidOrders: null,
        aovCents: null,
        repeatAccountBuyers: null,
        accountBuyers: null,
        returningAccountBuyers: null,
        returningRate: null,
        state: "unavailable",
        reason: unknownMode ? "original_payment_mode_unknown" : invalid
          ? "invalid_order_identity_or_currency"
          : "payment_refund_reconciliation_required",
      };
    }
    // Retention uses active paid orders; fully refunded orders remain in gross
    // capture/refund totals but do not imply a retained registered purchase.
    const counts = new Map<string, number>();
    for (const order of result.currentRevenueOrders)
      if (order.user_id) counts.set(order.user_id, (counts.get(order.user_id) ?? 0) + 1);
    const prior = new Set(result.prevRevenueOrders.map((order) => order.user_id).filter(Boolean));
    const returning = [...counts.keys()].filter((id) => prior.has(id)).length;
    const paidOrders = result.currentGrossOrders.length;
    return {
      currency,
      grossCents: result.currentGmv,
      refundCents: result.currentRefundCents,
      netCents: result.currentNetGmv,
      previousNetCents: result.prevNetGmv,
      netDeltaPct: result.prevNetGmv > 0
        ? (result.currentNetGmv - result.prevNetGmv) / result.prevNetGmv : null,
      paidOrders,
      aovCents: paidOrders ? Math.round(result.currentGmv / paidOrders) : null,
      repeatAccountBuyers: [...counts.values()].filter((count) => count > 1).length,
      accountBuyers: counts.size,
      returningAccountBuyers: returning,
      returningRate: counts.size ? returning / counts.size : null,
      state: "reconciled",
      reason: null,
    };
  });
}

export function malaysiaWeekWindows(weeksAgo: number, now = new Date()) {
  if (!Number.isInteger(weeksAgo) || weeksAgo < 0 || weeksAgo > 3)
    throw new Error("invalid_reporting_window");
  const shift = 8 * 3600000, day = 86400000;
  // Full Malaysia calendar weeks (Monday 00:00); current week is partial.
  const local = new Date(now.getTime() + shift);
  const startLocal =
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) -
    ((local.getUTCDay() + 6) % 7) * day - weeksAgo * 7 * day;
  const start = startLocal - shift;
  const end = weeksAgo === 0 ? now.getTime() : start + 7 * day;
  return {
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    previousStart: new Date(start - 7 * day).toISOString(),
    previousEnd: new Date(start - 7 * day + (end - start)).toISOString(),
    timezone: "Asia/Kuala_Lumpur" as const,
  };
}
