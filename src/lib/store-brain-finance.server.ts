import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  readStoreAnalyticsPages,
  readStoreAnalyticsRefundRows,
  readStoreAnalyticsPaymentRows,
} from "./store-analytics-revenue";
import {
  brainFinanceCohortHealth,
  malaysiaWeekWindows,
  summarizeBrainFinance,
  type BrainOrder,
} from "./store-brain-finance";
const LIMIT = 10000;
const FINANCE_ORDER_STATUSES = ["paid", "packed", "shipped", "delivered", "refunded"] as const;
type ReadState = "complete" | "unavailable";
type FinanceSourceHealth = {
  orders: ReadState;
  payments: ReadState;
  refunds: ReadState;
  currentOrders: number | null;
  previousOrders: number | null;
  explicitLiveOrders: number | null;
  excludedSandboxOrders: number | null;
  excludedFreeOrders: number | null;
  unknownModeOrders: number | null;
  unknownCurrencyOrders: number | null;
  modeBasis: "original_order_mode_explicit_live_only";
  accountBuyerBasis: "active_paid_order_accounts_excluding_fully_refunded";
};
export async function readStoreBrainFinance(
  weeksAgo: number,
  db = supabaseAdmin,
  now = new Date(),
) {
  const window = malaysiaWeekWindows(weeksAgo, now);
  const sourceHealth: FinanceSourceHealth = {
    orders: "unavailable", payments: "unavailable", refunds: "unavailable",
    currentOrders: null, previousOrders: null, explicitLiveOrders: null,
    excludedSandboxOrders: null, excludedFreeOrders: null,
    unknownModeOrders: null, unknownCurrencyOrders: null,
    modeBasis: "original_order_mode_explicit_live_only",
    accountBuyerBasis: "active_paid_order_accounts_excluding_fully_refunded",
  };
  const unavailable = (reason: string) => ({
    state: "unavailable" as const,
    reason, window, rows: [],
    sourceHealth: { ...sourceHealth },
    basis: "order_creation_cohort_as_of_read" as const,
    profitCents: null,
  });
  try {
    const orders = await readStoreAnalyticsPages<BrainOrder>(
      async (from, to) => {
        const result = await db.from("orders")
          .select("id,status,total_cents,created_at,payment_mode,currency,user_id", { count: "exact" })
          .in("status", [...FINANCE_ORDER_STATUSES])
          // Read original modes before classifying. Filtering to live/null here
          // would conceal unsupported modes and excluded-cohort diagnostics.
          .gte("created_at", window.previousStart)
          .lt("created_at", window.end)
          .order("created_at").order("id").range(from, to);
        if (result.count !== null && result.count > LIMIT)
          return { data: null, error: { message: "report_limit" }, count: result.count };
        return { data: result.data as BrainOrder[] | null, error: result.error, count: result.count };
      },
      (order) => order.id,
    );
    if (orders.error || !orders.data) return unavailable("orders_read_incomplete");
    if (orders.data.some((order) => !Number.isFinite(Date.parse(order.created_at)))) {
      return unavailable("invalid_order_timestamp");
    }
    const current = orders.data.filter((order) =>
      Date.parse(order.created_at) >= Date.parse(window.start) &&
      Date.parse(order.created_at) < Date.parse(window.end));
    const previous = orders.data.filter((order) =>
      Date.parse(order.created_at) >= Date.parse(window.previousStart) &&
      Date.parse(order.created_at) < Date.parse(window.previousEnd));
    sourceHealth.orders = "complete";
    Object.assign(sourceHealth, brainFinanceCohortHealth(current, previous));
    const ids = [...new Set([...current, ...previous]
      .filter((order) => order.payment_mode === "live")
      .map((order) => order.id).filter((id): id is string => !!id))];
    const [refunds, payments] = await Promise.all([
      readStoreAnalyticsRefundRows(ids, async (batch, from, to) =>
        await db.from("refund_requests")
          .select("id,order_id,status,amount_cents,provider_ref", { count: "exact" })
          .in("order_id", batch).order("id").range(from, to)),
      readStoreAnalyticsPaymentRows(ids, async (batch, from, to) =>
        await db.from("payments")
          .select("id,order_id,status,amount_cents,created_at", { count: "exact" })
          .in("order_id", batch).in("status", ["succeeded", "refunded"])
          .order("created_at", { ascending: false }).order("id", { ascending: false }).range(from, to)),
    ]);
    sourceHealth.refunds = refunds.error || !refunds.data ? "unavailable" : "complete";
    sourceHealth.payments = payments.error || !payments.data ? "unavailable" : "complete";
    if (refunds.error || payments.error || !refunds.data || !payments.data)
      return unavailable("payment_or_refund_read_incomplete");
    const rows = summarizeBrainFinance(current, previous, refunds.data, payments.data);
    return {
      state: rows.length === 0 ? ("empty" as const) :
        rows.every((row) => row.state === "reconciled") ? ("reconciled" as const) : ("partial" as const),
      reason: null,
      window,
      rows,
      sourceHealth: { ...sourceHealth },
      basis: "order_creation_cohort_as_of_read" as const,
      profitCents: null,
    };
  } catch {
    return unavailable("finance_source_unavailable");
  }
}
