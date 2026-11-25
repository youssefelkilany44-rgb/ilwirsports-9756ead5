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
export function summarizeBrainFinance(
  current: BrainOrder[],
  previous: BrainOrder[],
  refunds: StoreAnalyticsRefund[],
  payments: StoreAnalyticsPayment[],
): BrainFinanceRow[] {
  const all = [...current, ...previous].filter(
    (o) => o.payment_mode === "live" || o.payment_mode == null,
  );
  const currencies = [
    ...new Set(all.map((o) => o.currency?.trim().toUpperCase() || "UNKNOWN")),
  ].sort();
  if (!currencies.length) currencies.push("MYR");
  return currencies.map((currency) => {
    const matches = (o: BrainOrder) =>
      (o.payment_mode === "live" || o.payment_mode == null) &&
      (o.currency?.trim().toUpperCase() || "UNKNOWN") === currency;
    const curr = current.filter(matches),
      prev = previous.filter(matches);
    const ids = new Set([...curr, ...prev].map((o) => o.id));
    const result = calculateStoreAnalyticsRevenue(
      curr,
      prev,
      refunds.filter((r) => ids.has(r.order_id)),
      payments.filter((p) => ids.has(p.order_id)),
    );
    const issue = getStoreAnalyticsRefundUnknownMessage(result);
    const invalid =
      currency === "UNKNOWN" ||
      !/^[A-Z]{3}$/.test(currency) ||
      [...curr, ...prev].some((o) => !o.id);
    if (issue || invalid)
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
        reason: invalid
          ? "invalid_order_identity_or_currency"
          : "payment_refund_reconciliation_required",
      };
    const counts = new Map<string, number>();
    for (const o of result.currentRevenueOrders)
      if (o.user_id) counts.set(o.user_id, (counts.get(o.user_id) ?? 0) + 1);
    const prior = new Set(result.prevRevenueOrders.map((o) => o.user_id).filter(Boolean));
    const returning = [...counts.keys()].filter((id) => prior.has(id)).length;
    const paidOrders = result.currentGrossOrders.length;
    return {
      currency,
      grossCents: result.currentGmv,
      refundCents: result.currentRefundCents,
      netCents: result.currentNetGmv,
      previousNetCents: result.prevNetGmv,
      netDeltaPct:
        result.prevNetGmv > 0
          ? (result.currentNetGmv - result.prevNetGmv) / result.prevNetGmv
          : null,
      paidOrders,
      aovCents: paidOrders ? Math.round(result.currentGmv / paidOrders) : null,
      repeatAccountBuyers: [...counts.values()].filter((n) => n > 1).length,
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
  const shift = 8 * 3600000,
    day = 86400000;
  // Full Malaysia calendar weeks (Monday 00:00); current week is partial.
  const local = new Date(now.getTime() + shift);
  const startLocal =
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) -
    ((local.getUTCDay() + 6) % 7) * day -
    weeksAgo * 7 * day;
  const start = startLocal - shift;
  const end = weeksAgo === 0 ? now.getTime() : start + 7 * day;
  // Compare elapsed time of current week with equal duration of previous week.
  return {
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    previousStart: new Date(start - 7 * day).toISOString(),
    previousEnd: new Date(start - 7 * day + (end - start)).toISOString(),
    timezone: "Asia/Kuala_Lumpur" as const,
  };
}
