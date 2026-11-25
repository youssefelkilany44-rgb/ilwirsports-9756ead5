import { describe, expect, it } from "vitest";
import {
  buildStoreAnalyticsFunnel,
  buildStoreAnalyticsMetrics,
  formatStoreAnalyticsMoney,
  projectStoreAnalyticsFinance,
  storeAnalyticsCsv,
  storeAnalyticsDelta,
  storeAnalyticsRatio,
} from "@/lib/store-analytics-report";
import {
  isLiveOrder,
  type StoreAnalyticsOrder,
  type StoreAnalyticsPayment,
} from "@/lib/store-analytics-revenue";
import type { StoreAnalyticsMoneyEvent } from "@/lib/store-analytics-money-events";

const order = (
  id: string,
  currency: string | null = "MYR",
  payment_mode: string | null = "live",
): StoreAnalyticsOrder => ({
  id,
  currency,
  payment_mode,
  status: "paid",
  total_cents: 1000,
  created_at: "2026-11-24T04:00:00Z",
});
const capture = (id: string): StoreAnalyticsPayment => ({
  id: `capture-${id}`,
  order_id: id,
  amount_cents: 1000,
  status: "succeeded",
  created_at: "2026-11-24T04:00:01Z",
});
const item = (id: string) => ({
  id: `item-${id}`,
  order_id: id,
  quantity: 2,
  unit_price_cents: 500,
  product_title: "Training shirt",
});
const money = (id: string, mode: string | null = "live"): StoreAnalyticsMoneyEvent => ({
  id,
  event: "payment_success",
  mode,
  version_id: "version-1",
  user_id: null,
  amount_cents: 1000,
  created_at: "2026-11-24T04:00:01Z",
});

describe("R10 analytics: immutable mode and currency-qualified finance", () => {
  it.each([null, undefined, "", "unknown", "LIVE", "sandbox", "free", "preview"])(
    "does not infer live mode from %s",
    (mode) => {
      expect(isLiveOrder({ ...order("a"), payment_mode: mode })).toBe(false);
    },
  );

  it("requires a currency for mixed sources and retains separately reconciled amounts", () => {
    const current = [order("myr"), order("usd", "USD")];
    const projection = projectStoreAnalyticsFinance(
      current,
      [],
      [],
      [capture("myr"), capture("usd")],
    );
    expect(projection.finance).toMatchObject({
      state: "select_currency",
      currency: null,
      currencies: ["MYR", "USD"],
    });
    expect(projection.finance.by_currency.map((row) => [row.currency, row.netCents])).toEqual([
      ["MYR", 1000],
      ["USD", 1000],
    ]);
    expect(buildStoreAnalyticsMetrics(projection, [item("myr"), item("usd")], true)).toMatchObject({
      gmv_cents: null,
      net_gmv_cents: null,
      aov_cents: null,
      paid_revenue_orders: null,
      units_sold: null,
      top_products: [],
    });
    const selected = projectStoreAnalyticsFinance(
      current,
      [],
      [],
      [capture("myr"), capture("usd")],
      "USD",
    );
    expect(buildStoreAnalyticsMetrics(selected, [item("myr"), item("usd")], true)).toMatchObject({
      currency: "USD",
      gmv_cents: 1000,
      aov_cents: 1000,
      units_sold: 2,
      top_products: [{ title: "Training shirt", currency: "USD", revenue_cents: 1000, units: 2 }],
      deltas: { gmv_pct: null, orders_pct: null },
    });
  });

  it("keeps unknown original mode unavailable even with a matching captured payment", () => {
    const projection = projectStoreAnalyticsFinance(
      [order("legacy", "MYR", null)],
      [],
      [],
      [capture("legacy")],
    );
    expect(projection.finance).toMatchObject({
      state: "unavailable",
      reason: "original_payment_mode_unknown",
    });
    expect(buildStoreAnalyticsMetrics(projection, [item("legacy")], true).gmv_cents).toBeNull();
    expect(projection.finance.coverage.unknownModeOrders).toBe(1);
  });

  it("retains unknown currency evidence without inventing an MYR zero or merging into known buckets", () => {
    const projection = projectStoreAnalyticsFinance(
      [order("known"), order("unknown", null)],
      [],
      [],
      [capture("known"), capture("unknown")],
    );
    expect(projection.finance.currency).toBeNull();
    expect(projection.finance.by_currency.find((row) => row.currency === "UNKNOWN")).toMatchObject({
      state: "unavailable",
      netCents: null,
    });
    const selected = projectStoreAnalyticsFinance(
      [order("known"), order("unknown", null)],
      [],
      [],
      [capture("known"), capture("unknown")],
      "MYR",
    );
    expect(buildStoreAnalyticsMetrics(selected, [item("known")], false).gmv_cents).toBe(1000);
    expect(selected.finance.coverage.unknownCurrencyOrders).toBe(1);
    expect(projectStoreAnalyticsFinance([], [], [], []).finance).toMatchObject({
      state: "empty",
      currency: null,
      by_currency: [],
    });
  });

  it("separates excluded free and sandbox records from the live financial cohort", () => {
    const current = [
      order("live"),
      order("free", "MYR", "free"),
      order("sandbox", "USD", "sandbox"),
    ];
    const projection = projectStoreAnalyticsFinance(
      current,
      [],
      [],
      current.map((value) => capture(value.id!)),
    );
    expect(projection.finance.coverage).toMatchObject({
      explicitLiveOrders: 1,
      excludedFreeOrders: 1,
      excludedSandboxOrders: 1,
    });
    expect(buildStoreAnalyticsMetrics(projection, [item("live")], true).gmv_cents).toBe(1000);
  });

  it("preserves capture/refund reconciliation gates and counts a confirmed refund once", () => {
    const current = [{ ...order("refunded"), status: "refunded" }];
    const refunds = [
      {
        id: "refund-1",
        order_id: "refunded",
        status: "refunded",
        provider_ref: "provider-receipt",
        amount_cents: 1000,
      },
    ];
    const payments = [{ ...capture("refunded"), status: "refunded" }];
    const metrics = buildStoreAnalyticsMetrics(
      projectStoreAnalyticsFinance(current, [], refunds, payments),
      [],
      true,
    );
    expect(metrics).toMatchObject({
      gmv_cents: 1000,
      refund_cents: 1000,
      net_gmv_cents: 0,
      aov_cents: null,
    });
    const duplicateCapture = projectStoreAnalyticsFinance(current, [], refunds, [
      ...payments,
      { ...payments[0], id: "second-capture" },
    ]);
    expect(duplicateCapture.finance.state).toBe("unavailable");
    expect(buildStoreAnalyticsMetrics(duplicateCapture, [], true).gmv_cents).toBeNull();
    const unverifiedRefund = projectStoreAnalyticsFinance(
      current,
      [],
      [{ ...refunds[0], status: "processing" }],
      payments,
    );
    expect(unverifiedRefund.finance.state).toBe("unavailable");
  });

  it("distinguishes known zero, missing line items and undefined comparisons", () => {
    const previous = [order("prior")];
    const emptyCurrent = projectStoreAnalyticsFinance([], previous, [], [capture("prior")]);
    expect(buildStoreAnalyticsMetrics(emptyCurrent, [item("prior")], true)).toMatchObject({
      gmv_cents: 0,
      units_sold: 0,
      paid_revenue_orders: 0,
      aov_cents: null,
      units_per_transaction: null,
      deltas: { gmv_pct: -100, aov_pct: null, upt_pct: null },
    });
    const current = projectStoreAnalyticsFinance([order("current")], [], [], [capture("current")]);
    expect(buildStoreAnalyticsMetrics(current, [], true)).toMatchObject({
      gmv_cents: 1000,
      units_sold: null,
      units_per_transaction: null,
      item_state: "unavailable",
    });
    expect(
      buildStoreAnalyticsMetrics(current, [{ ...item("current"), quantity: null }], true)
        .units_sold,
    ).toBeNull();
    expect(storeAnalyticsDelta(10, 0)).toBeNull();
    expect(storeAnalyticsDelta(0, 0)).toBeNull();
    expect(storeAnalyticsRatio(0, 0)).toBeNull();
    expect(storeAnalyticsRatio(0, 10)).toBe(0);
  });
});

describe("R10 analytics: one event and export definition", () => {
  it("ignores duplicate client money signals and explicitly separates every original mode", () => {
    const client = [
      { id: "view-live", name: "store_view", props: { mode: "live" }, created_at: "2026-11-24" },
      { id: "view-unknown", name: "store_view", props: {}, created_at: "2026-11-24" },
      {
        id: "client-paid",
        name: "payment_success",
        props: { mode: "live", version_id: "version-1" },
        created_at: "2026-11-24",
      },
    ];
    const report = buildStoreAnalyticsFunnel(client, [
      money("live"),
      money("preview", "preview"),
      money("sandbox", "sandbox"),
      money("free", "free"),
      money("unknown", null),
    ]);
    expect(report.funnel.live).toMatchObject({
      views: 1,
      payment_success: 1,
      conversion_pct: 100,
      checkout_completion_pct: null,
    });
    expect(report.funnel.preview.payment_success).toBe(2);
    expect(report.funnel.free.payment_success).toBe(1);
    expect(report.funnel.unknown).toMatchObject({ views: 1, payment_success: 1 });
    expect(report.version_funnel[0].live.payment_success).toBe(1);
    expect(report.guest_vs_authed.live.guest.revenue_cents).toBeNull();
    expect(report.guest_vs_authed.live.guest.payment_success).toBe(1);
  });

  it("exports the same currency/state and leaves unknown amount or denominator blank", () => {
    const funnel = buildStoreAnalyticsFunnel([], []).funnel.live;
    const csv = storeAnalyticsCsv({
      mode: "live",
      range: "7d",
      versions: [],
      funnel,
      revenueCents: null,
      currency: null,
      financialState: "select_currency",
    });
    const cells = csv.split("\n")[1].split(",");
    expect(cells.slice(4, 9)).toEqual(["0", "0", "0", "0", '""']);
    expect(cells.slice(9, 12)).toEqual(['""', '""', '"select_currency"']);
    expect(formatStoreAnalyticsMoney(null, "MYR")).toBe("Unavailable");
    expect(formatStoreAnalyticsMoney(0, "MYR")).toBe("MYR 0.00");
    expect(formatStoreAnalyticsMoney(1000, "USD")).toBe("USD 10.00");
  });
  it("exports observed currencies separately when no scalar is selected, preserving spreadsheet safety", () => {
    const projection = projectStoreAnalyticsFinance(
      [order("myr"), order("usd", "USD")],
      [],
      [],
      [capture("myr"), capture("usd")],
    );
    const funnel = buildStoreAnalyticsFunnel([], []).funnel.live;
    const csv = storeAnalyticsCsv({
      mode: "live",
      range: "7d",
      currency: null,
      financialState: "select_currency",
      funnel,
      revenueCents: null,
      financeRows: projection.finance.by_currency,
      versions: [
        {
          id: "v",
          label: "=cmd",
          cart_add: 0,
          checkout_start: 0,
          payment_success: 0,
          payment_failure: 0,
          conversion_pct: null,
        },
      ],
    });
    expect(csv).toContain('"\t=cmd"');
    expect(csv.split("\n").filter((row) => row.startsWith('"CURRENCY"'))).toHaveLength(2);
    expect(csv).toContain(',1000,"MYR","reconciled",1000,0,"order_creation_cohort"');
    expect(csv).toContain(',1000,"USD","reconciled",1000,0,"order_creation_cohort"');
  });
});
