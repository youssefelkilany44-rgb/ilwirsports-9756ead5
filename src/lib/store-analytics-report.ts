import {
  brainFinanceCohortHealth,
  summarizeBrainFinance,
  type BrainFinanceRow,
} from "./store-brain-finance";
import {
  calculateStoreAnalyticsRevenue,
  isLiveOrder,
  type StoreAnalyticsOrder,
  type StoreAnalyticsOrderItem,
  type StoreAnalyticsPayment,
  type StoreAnalyticsRefund,
} from "./store-analytics-revenue";
import type { StoreAnalyticsMoneyEvent } from "./store-analytics-money-events";
import { csvSpreadsheetCell } from "./csv-safe";

export const STORE_ANALYTICS_MODES = ["live", "preview", "free", "unknown"] as const;
export type StoreAnalyticsMode = (typeof STORE_ANALYTICS_MODES)[number];
export const STORE_ANALYTICS_EVENTS = [
  "store_view",
  "product_view",
  "cart_add",
  "checkout_start",
  "payment_success",
  "payment_failure",
] as const;
type EventName = (typeof STORE_ANALYTICS_EVENTS)[number];
type Counts = Record<EventName, number>;
type ModeMap<T> = Record<StoreAnalyticsMode, T>;
export type StoreAnalyticsFunnelEvent = {
  id: string;
  name: string;
  props?: unknown;
  created_at: string;
};

const mapModes = <T>(make: () => T): ModeMap<T> => ({
  live: make(),
  preview: make(),
  free: make(),
  unknown: make(),
});
const emptyCounts = (): Counts => ({
  store_view: 0,
  product_view: 0,
  cart_add: 0,
  checkout_start: 0,
  payment_success: 0,
  payment_failure: 0,
});
export function storeAnalyticsEventMode(mode: unknown): StoreAnalyticsMode {
  if (mode === "live" || mode === "free") return mode;
  if (mode === "preview" || mode === "sandbox") return "preview";
  return "unknown";
}
export function storeAnalyticsRatio(num: number | null, den: number | null): number | null {
  return num !== null && den !== null && den > 0 ? Math.round((num / den) * 1000) / 10 : null;
}
export function storeAnalyticsDelta(curr: number | null, prev: number | null): number | null {
  return curr !== null && prev !== null && prev > 0
    ? Math.round(((curr - prev) / prev) * 1000) / 10
    : null;
}
const withRatios = (counts: Counts) => ({
  ...counts,
  views: counts.store_view,
  conversion_pct: storeAnalyticsRatio(counts.payment_success, counts.store_view),
  store_to_paid_pct: storeAnalyticsRatio(counts.payment_success, counts.store_view),
  checkout_completion_pct: storeAnalyticsRatio(counts.payment_success, counts.checkout_start),
});

export type StoreAnalyticsFunnel = ReturnType<typeof withRatios>;

/** Browser checkout/payment events are deliberately excluded: only the server ledger owns them. */
export function buildStoreAnalyticsFunnel(
  clientEvents: StoreAnalyticsFunnelEvent[],
  moneyEvents: StoreAnalyticsMoneyEvent[],
) {
  const counts = mapModes(emptyCounts);
  const versions = new Map<string, ModeMap<Counts>>();
  const guests = mapModes(() => ({ guest: emptyCounts(), authed: emptyCounts() }));
  const count = (name: EventName, mode: StoreAnalyticsMode, version: unknown) => {
    counts[mode][name] += 1;
    if (typeof version === "string" && version) {
      const row = versions.get(version) ?? mapModes(emptyCounts);
      row[mode][name] += 1;
      versions.set(version, row);
    }
  };
  for (const event of clientEvents) {
    if (event.name !== "store_view" && event.name !== "product_view" && event.name !== "cart_add")
      continue;
    const props =
      event.props && typeof event.props === "object" && !Array.isArray(event.props)
        ? (event.props as Record<string, unknown>)
        : {};
    count(event.name, storeAnalyticsEventMode(props.mode), props.version_id);
  }
  for (const event of moneyEvents) {
    const mode = storeAnalyticsEventMode(event.mode);
    count(event.event, mode, event.version_id);
    guests[mode][event.user_id ? "authed" : "guest"][event.event] += 1;
  }
  const funnel = {
    live: withRatios(counts.live),
    preview: withRatios(counts.preview),
    free: withRatios(counts.free),
    unknown: withRatios(counts.unknown),
  };
  const events = Object.fromEntries(
    STORE_ANALYTICS_EVENTS.map((name) => [
      name,
      {
        live: counts.live[name],
        preview: counts.preview[name],
        free: counts.free[name],
        unknown: counts.unknown[name],
      },
    ]),
  ) as Record<EventName, ModeMap<number>>;
  const version_funnel = [...versions].map(([id, modes]) => ({
    id,
    label: undefined as string | undefined,
    ...(Object.fromEntries(
      STORE_ANALYTICS_MODES.map((mode) => [
        mode,
        {
          ...modes[mode],
          conversion_pct: storeAnalyticsRatio(modes[mode].payment_success, modes[mode].cart_add),
        },
      ]),
    ) as ModeMap<Counts & { conversion_pct: number | null }>),
  }));
  const guest_vs_authed = Object.fromEntries(
    STORE_ANALYTICS_MODES.map((mode) => [
      mode,
      {
        // These sources carry event counts, not reconciled, currency-qualified revenue.
        guest: { ...guests[mode].guest, revenue_cents: null },
        authed: { ...guests[mode].authed, revenue_cents: null },
        revenue_state: "unavailable_from_event_source" as const,
        guest_conversion_pct: storeAnalyticsRatio(
          guests[mode].guest.payment_success,
          guests[mode].guest.checkout_start,
        ),
        authed_conversion_pct: storeAnalyticsRatio(
          guests[mode].authed.payment_success,
          guests[mode].authed.checkout_start,
        ),
      },
    ]),
  ) as ModeMap<{
    guest: Counts & { revenue_cents: null };
    authed: Counts & { revenue_cents: null };
    revenue_state: "unavailable_from_event_source";
    guest_conversion_pct: number | null;
    authed_conversion_pct: number | null;
  }>;
  return { funnel, events, version_funnel, guest_vs_authed };
}

const currencyOf = (order: StoreAnalyticsOrder) =>
  order.currency?.trim().toUpperCase() || "UNKNOWN";

/** Reuse Store Brain's captured-payment/refund and original-mode reconciliation authority. */
export function projectStoreAnalyticsFinance(
  current: StoreAnalyticsOrder[],
  previous: StoreAnalyticsOrder[],
  refunds: StoreAnalyticsRefund[],
  payments: StoreAnalyticsPayment[],
  requestedCurrency?: string,
) {
  const currentBrain = current.map((order) => ({ ...order, currency: order.currency ?? null }));
  const previousBrain = previous.map((order) => ({ ...order, currency: order.currency ?? null }));
  const by_currency = summarizeBrainFinance(currentBrain, previousBrain, refunds, payments);
  const currencies = by_currency
    .map((row) => row.currency)
    .filter((value) => /^[A-Z]{3}$/.test(value));
  const currency =
    requestedCurrency?.trim().toUpperCase() ||
    (by_currency.length === 1 && currencies.length === 1 ? currencies[0] : null);
  const row = by_currency.find((value) => value.currency === currency);
  const state = row
    ? row.state
    : by_currency.length === 0
      ? "empty"
      : currency === null && currencies.length > 0
        ? "select_currency"
        : "unavailable";
  const reason =
    row?.reason ??
    (state === "empty"
      ? "no_order_currency"
      : state === "select_currency"
        ? "select_a_currency"
        : state === "unavailable"
          ? "currency_not_verified"
          : null);
  const currentOrders = current.filter(
    (order) => isLiveOrder(order) && currencyOf(order) === currency,
  );
  const previousOrders = previous.filter(
    (order) => isLiveOrder(order) && currencyOf(order) === currency,
  );
  const ids = new Set([...currentOrders, ...previousOrders].map((order) => order.id));
  const revenue = calculateStoreAnalyticsRevenue(
    currentOrders,
    previousOrders,
    refunds.filter((refund) => ids.has(refund.order_id)),
    payments.filter((payment) => ids.has(payment.order_id)),
  );
  return {
    finance: {
      state,
      reason,
      currency,
      currencies,
      by_currency,
      coverage: brainFinanceCohortHealth(currentBrain, previousBrain),
      basis: "order_creation_cohort" as const,
    },
    currentOrders,
    previousOrders,
    revenue,
  };
}

/** Pure, shared scalar projection. No mixed-currency sum escapes through a compatibility field. */
export function buildStoreAnalyticsMetrics(
  projection: ReturnType<typeof projectStoreAnalyticsFinance>,
  items: StoreAnalyticsOrderItem[],
  hasPrevious: boolean,
) {
  const { finance, revenue } = projection;
  const known = finance.state === "reconciled";
  const currentIds = new Set(revenue.currentRevenueOrders.map((order) => order.id));
  const previousIds = new Set(revenue.prevRevenueOrders.map((order) => order.id));
  const currentItems = items.filter((item) => currentIds.has(item.order_id));
  const previousItems = items.filter((item) => previousIds.has(item.order_id));
  const itemTotals = (rows: StoreAnalyticsOrderItem[], ids: Set<string | null | undefined>) => {
    const present = new Set(rows.map((item) => item.order_id));
    const valid =
      [...ids].every((id) => typeof id === "string" && present.has(id)) &&
      rows.every(
        (item) =>
          Number.isSafeInteger(item.quantity) &&
          (item.quantity ?? -1) >= 0 &&
          Number.isSafeInteger(item.unit_price_cents) &&
          (item.unit_price_cents ?? -1) >= 0,
      );
    const units = valid ? rows.reduce((sum, item) => sum + item.quantity!, 0) : null;
    return units !== null && Number.isSafeInteger(units) ? units : null;
  };
  const units = known ? itemTotals(currentItems, currentIds) : null;
  const previousUnits = known ? itemTotals(previousItems, previousIds) : null;
  const count = known ? revenue.currentRevenueOrders.length : null;
  const previousCount = known ? revenue.prevRevenueOrders.length : null;
  const aov = count ? Math.round(revenue.currentPaidGmv / count) : null;
  const previousAov = previousCount ? Math.round(revenue.prevPaidGmv / previousCount) : null;
  const upt = units !== null && count ? Math.round((units / count) * 10) / 10 : null;
  const previousUpt =
    previousUnits !== null && previousCount
      ? Math.round((previousUnits / previousCount) * 10) / 10
      : null;
  const totals = new Map<
    string,
    { title: string; units: number; revenue_cents: number; currency: string | null }
  >();
  if (units !== null)
    for (const item of currentItems) {
      const title = item.product_title ?? "Untitled line item";
      const product = totals.get(title) ?? {
        title,
        units: 0,
        revenue_cents: 0,
        currency: finance.currency,
      };
      product.units += item.quantity!;
      product.revenue_cents += item.quantity! * item.unit_price_cents!;
      totals.set(title, product);
    }
  const validProducts = [...totals.values()].every((product) =>
    Number.isSafeInteger(product.revenue_cents),
  );
  const metrics = {
    currency: finance.currency,
    state: finance.state,
    gmv_cents: known ? revenue.currentGmv : null,
    net_gmv_cents: known ? revenue.currentNetGmv : null,
    refund_cents: known ? revenue.currentRefundCents : null,
    aov_cents: aov,
    units_per_transaction: upt,
    paid_revenue_orders: count,
    units_sold: units,
    item_state: units !== null && validProducts ? ("available" as const) : ("unavailable" as const),
    top_products: validProducts
      ? [...totals.values()].sort((a, b) => b.revenue_cents - a.revenue_cents).slice(0, 10)
      : [],
    deltas: {
      gmv_pct: storeAnalyticsDelta(
        known ? revenue.currentGmv : null,
        known && hasPrevious ? revenue.prevGmv : null,
      ),
      net_gmv_pct: storeAnalyticsDelta(
        known ? revenue.currentNetGmv : null,
        known && hasPrevious ? revenue.prevNetGmv : null,
      ),
      orders_pct: storeAnalyticsDelta(count, hasPrevious ? previousCount : null),
      aov_pct: storeAnalyticsDelta(aov, hasPrevious ? previousAov : null),
      upt_pct: storeAnalyticsDelta(upt, hasPrevious ? previousUpt : null),
    },
  };
  return metrics;
}

export function formatStoreAnalyticsMoney(
  cents: number | null | undefined,
  currency: string | null | undefined,
) {
  return typeof cents === "number" &&
    Number.isFinite(cents) &&
    currency &&
    /^[A-Z]{3}$/.test(currency)
    ? `${currency} ${(cents / 100).toFixed(2)}`
    : "Unavailable";
}

export function storeAnalyticsCsv(input: {
  mode: StoreAnalyticsMode;
  range: string;
  currency: string | null;
  financialState: string;
  versions: Array<{
    id: string;
    label?: string;
    cart_add: number;
    checkout_start: number;
    payment_success: number;
    payment_failure: number;
    conversion_pct: number | null;
  }>;
  funnel: {
    cart_add: number;
    checkout_start: number;
    payment_success: number;
    payment_failure: number;
    conversion_pct: number | null;
  };
  revenueCents: number | null;
  netRevenueCents?: number | null;
  refundCents?: number | null;
  financeRows?: BrainFinanceRow[];
}) {
  const header = [
    "version_id",
    "version_label",
    "mode",
    "range",
    "cart_add",
    "checkout_start",
    "payment_success",
    "payment_failure",
    "conversion_pct",
    "revenue_cents",
    "currency",
    "financial_state",
    "net_revenue_cents",
    "refund_cents",
    "amount_basis",
  ];
  const rows = input.versions.map((row) => [
    row.id,
    row.label ?? "",
    input.mode,
    input.range,
    row.cart_add,
    row.checkout_start,
    row.payment_success,
    row.payment_failure,
    row.conversion_pct ?? "",
    "",
    "",
    "not_attributed_to_version",
    "",
    "",
    "not_attributed_to_version",
  ]);
  rows.push([
    "TOTAL",
    "All versions",
    input.mode,
    input.range,
    input.funnel.cart_add,
    input.funnel.checkout_start,
    input.funnel.payment_success,
    input.funnel.payment_failure,
    input.funnel.conversion_pct ?? "",
    input.revenueCents ?? "",
    input.currency ?? "",
    input.financialState,
    input.netRevenueCents ?? "",
    input.refundCents ?? "",
    input.mode === "live" ? "order_creation_cohort" : "not_live_money",
  ]);
  // With no scalar currency selected, retain each observed currency in its own row.
  // Never repeat a selected scalar amount in extra currency rows.
  if (input.mode === "live" && input.currency === null)
    for (const row of input.financeRows ?? []) {
      rows.push([
        "CURRENCY",
        "All versions",
        "live",
        input.range,
        "",
        "",
        "",
        "",
        "",
        row.grossCents ?? "",
        row.currency,
        row.state,
        row.netCents ?? "",
        row.refundCents ?? "",
        "order_creation_cohort",
      ]);
    }
  return [header, ...rows].map((row) => row.map(csvSpreadsheetCell).join(",")).join("\n");
}
