import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const fixture = vi.hoisted(() => ({
  rows: {} as Record<string, Row[]>,
  reads: [] as Array<{ table: string; projection: string; exact: boolean }>,
  fail: "",
  allowed: true,
  pageCap: 2,
}));

function database() {
  return {
    from(table: string) {
      let rows = [...(fixture.rows[table] ?? [])];
      let start = 0,
        end = Number.MAX_SAFE_INTEGER,
        exact = false;
      const query = {
        select(projection: string, options?: { count?: string }) {
          exact = options?.count === "exact";
          fixture.reads.push({ table, projection, exact });
          return query;
        },
        in(field: string, values: unknown[]) {
          rows = rows.filter((row) => values.includes(row[field]));
          return query;
        },
        eq(field: string, value: unknown) {
          rows = rows.filter((row) => field.includes(".") || row[field] === value);
          return query;
        },
        gte(field: string, value: string) {
          rows = rows.filter((row) => String(row[field]) >= value);
          return query;
        },
        lte(field: string, value: number) {
          rows = rows.filter((row) => Number(row[field]) <= value);
          return query;
        },
        order() {
          return query;
        },
        range(from: number, to: number) {
          start = from;
          end = Math.min(to, from + fixture.pageCap - 1);
          return query;
        },
        limit(limit: number) {
          end = limit - 1;
          return query;
        },
        then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
          const failed = fixture.fail === table;
          return Promise.resolve({
            data: failed ? null : rows.slice(start, end + 1),
            error: failed ? { message: "fixture source unavailable" } : null,
            count: exact ? rows.length : null,
          }).then(resolve, reject);
        },
      };
      return query;
    },
  };
}

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let parse = (data: unknown): unknown => data;
    const chain = {
      middleware: () => chain,
      inputValidator: (validator: (data: unknown) => unknown) => {
        parse = validator;
        return chain;
      },
      handler: (handler: (input: unknown) => unknown) => (input?: { data?: unknown }) =>
        handler({
          data: parse(input?.data),
          context: { supabase: database(), userId: "admin-test" },
        }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => database().from(table) },
}));
vi.mock("@/lib/store/order-entitlement-fulfilment.server", () => ({
  entitlementOnlyFulfilmentRefusal: vi.fn(),
  isPhysicalFulfilmentAction: vi.fn(),
}));
vi.mock("@/lib/store/product-payment-rails.server", () => ({ saveProductPaymentRails: vi.fn() }));
vi.mock("@/lib/store/catalog-rollback.server", () => ({ executeStaffCatalogRollback: vi.fn() }));
vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (tool: unknown) => tool }));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: async () => ({ ok: fixture.allowed }),
  guardError: () => ({ error: "forbidden" }),
  errorResult: (message: string, code: string) => ({ error: code, message }),
  jsonResult: (payload: unknown) => payload,
  supabaseServiceRole: () => database(),
}));

import { getStoreAnalytics } from "@/lib/store-admin.functions";
import tool from "@/lib/mcp/tools/admin-get-store-analytics";
import { storeAnalyticsCsv } from "@/lib/store-analytics-report";

type UiReport = Awaited<ReturnType<typeof getStoreAnalytics>>;
type McpReport = {
  finance: UiReport["finance"];
  metrics: UiReport["metrics"];
  funnel: UiReport["funnel"]["live"];
  unknown_funnel: UiReport["funnel"]["live"];
  error?: string;
  revenue_cents: number | null;
  low_stock: Array<{ sku: string; stock: number; product_title: string }>;
};
const callMcp = (input: unknown) =>
  (tool as unknown as { handler: (value: unknown, ctx: unknown) => Promise<McpReport> }).handler(
    input,
    {},
  );
const date = "2026-11-24T04:00:00.000Z";
const makeOrder = (id: string, currency: string | null, payment_mode: string | null = "live") => ({
  id,
  currency,
  payment_mode,
  status: "paid",
  total_cents: 1000,
  created_at: date,
  user_id: "registered-user",
  guest_email: null,
});
function configure(orders: Row[]) {
  fixture.rows = {
    user_roles: [{ user_id: "admin-test", role: "admin" }],
    orders,
    payments: orders.map((order) => ({
      id: `capture-${order.id}`,
      order_id: order.id,
      status: "succeeded",
      amount_cents: 1000,
      created_at: date,
    })),
    order_items: orders.map((order) => ({
      id: `item-${order.id}`,
      order_id: order.id,
      quantity: 2,
      unit_price_cents: 500,
      product_title: "Training shirt",
    })),
    analytics_events: [
      { id: "view", name: "store_view", props: { mode: "live" }, created_at: date },
      { id: "unknown-view", name: "store_view", props: {}, created_at: date },
      { id: "client-paid", name: "payment_success", props: { mode: "live" }, created_at: date },
    ],
    store_events: [
      {
        id: "server-paid",
        event: "payment_success",
        mode: "live",
        version_id: null,
        user_id: null,
        amount_cents: 1000,
        created_at: date,
      },
    ],
  };
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-25T00:00:00.000Z"));
  fixture.reads = [];
  fixture.fail = "";
  fixture.allowed = true;
  configure([makeOrder("myr", "MYR"), makeOrder("usd", "USD")]);
});
afterEach(() => vi.useRealTimers());

describe("R10 actual UI server and MCP report parity", () => {
  it.each([
    [{ title: "Object relation" }, "Object relation"],
    [[{ title: "Singleton relation" }], "Singleton relation"],
    [[], "Unknown Product"],
    [[{ title: "First" }, { title: "Second" }], "Unknown Product"],
    [null, "Unknown Product"],
    [{ title: 17 }, "Unknown Product"],
  ])("keeps low-stock product identity tied to one observed relation", async (products, title) => {
    fixture.rows.product_variants = [{ sku: "SKU-1", stock: 2, products }];
    const report = await callMcp({ time_range: "7d", currency: "MYR" });
    expect(report.low_stock).toEqual([{ sku: "SKU-1", stock: 2, product_title: title }]);
  });

  it("reads complete currency/mode sources and returns the same unavailable mixed scalar", async () => {
    const ui = await getStoreAnalytics({ data: { range: "7d" } });
    const mcp = await callMcp({ time_range: "7d" });
    expect(ui.finance).toEqual(mcp.finance);
    expect(ui.metrics.gmv_cents).toBeNull();
    expect(mcp.revenue_cents).toBeNull();
    expect(ui.funnel.live).toEqual(mcp.funnel);
    expect(ui.funnel.unknown).toEqual(mcp.unknown_funnel);
    expect(ui.funnel.live.payment_success).toBe(1);
    expect(ui.funnel.unknown.views).toBe(1);
    const orderReads = fixture.reads.filter((read) => read.table === "orders");
    expect(orderReads).toHaveLength(2);
    expect(
      orderReads.every(
        (read) =>
          read.exact &&
          read.projection.includes("currency") &&
          read.projection.includes("payment_mode"),
      ),
    ).toBe(true);
    expect(fixture.reads.find((read) => read.table === "preview_orders")).toMatchObject({
      exact: true,
    });
  });

  it("uses one selected currency and reconciled value in UI, MCP and the actual CSV projection", async () => {
    const ui = await getStoreAnalytics({ data: { range: "7d", currency: "USD" } });
    const mcp = await callMcp({ time_range: "7d", currency: "USD" });
    expect(ui.metrics.gmv_cents).toBe(1000);
    expect(ui.metrics.gmv_cents).toBe(mcp.revenue_cents);
    expect(ui.metrics.top_products).toEqual(mcp.metrics.top_products);
    expect(ui.metrics.units_sold).toBe(2);
    expect(ui.metrics.deltas.gmv_pct).toBeNull();
    expect(mcp.funnel.checkout_completion_pct).toBeNull();
    const csv = storeAnalyticsCsv({
      mode: "live",
      range: "7d",
      versions: [],
      funnel: ui.funnel.live,
      revenueCents: ui.orders.live.revenue_cents,
      currency: ui.orders.live.currency,
      financialState: ui.orders.live.financial_state,
    });
    expect(csv.split("\n")[1]).toContain(',1000,"USD","reconciled"');
  });

  it("does not reinterpret captured unknown-mode or unknown-currency orders", async () => {
    configure([makeOrder("legacy", "MYR", null), makeOrder("unknown", null)]);
    const ui = await getStoreAnalytics({ data: { range: "7d", currency: "MYR" } });
    const mcp = await callMcp({ time_range: "7d", currency: "MYR" });
    expect(ui.finance).toEqual(mcp.finance);
    expect(ui.finance.state).toBe("unavailable");
    expect(ui.metrics.gmv_cents).toBeNull();
    expect(mcp.revenue_cents).toBeNull();
    expect(ui.orders.unknown.orders).toBe(1);
  });

  it("paginates preview records instead of showing a silently capped simulated total", async () => {
    fixture.rows.preview_orders = Array.from({ length: 5 }, (_, id) => ({
      id: `preview-${id}`,
      status: "paid",
      total_cents: 100,
      currency: "USD",
      created_at: date,
    }));
    const ui = await getStoreAnalytics({ data: { range: "7d", mode: "preview", currency: "USD" } });
    expect(ui.orders.preview).toMatchObject({
      orders: 5,
      revenue_cents: 500,
      currency: "USD",
      financial_state: "simulated",
    });
    expect(fixture.reads.filter((read) => read.table === "preview_orders")).toHaveLength(3);
  });

  it.each(["orders", "payments", "refund_requests", "store_events"])(
    "keeps %s read failure distinct from zero",
    async (table) => {
      fixture.fail = table;
      await expect(getStoreAnalytics({ data: { range: "7d", currency: "MYR" } })).rejects.toThrow();
      expect((await callMcp({ time_range: "7d", currency: "MYR" })).error).toBe(
        "analytics_read_failed",
      );
    },
  );

  it("keeps malformed/refund evidence unavailable in both endpoints", async () => {
    fixture.rows.refund_requests = [
      {
        id: "refund",
        order_id: "myr",
        status: "unverified",
        provider_ref: null,
        amount_cents: null,
      },
    ];
    await expect(getStoreAnalytics({ data: { range: "7d", currency: "MYR" } })).rejects.toThrow(
      /unverified/i,
    );
    const mcp = await callMcp({ time_range: "7d", currency: "MYR" });
    expect(mcp.error).toBe("analytics_unverified_refunds");
  });

  it("does not subtract an in-flight refund request from settled net revenue", async () => {
    fixture.rows.refund_requests = [
      {
        id: "pending-refund",
        order_id: "myr",
        status: "processing",
        provider_ref: null,
        amount_cents: null,
      },
    ];
    const ui = await getStoreAnalytics({ data: { range: "7d", currency: "MYR" } });
    const mcp = await callMcp({ time_range: "7d", currency: "MYR" });
    expect(ui.metrics).toMatchObject({ gmv_cents: 1000, net_gmv_cents: 1000, refund_cents: 0 });
    expect(mcp.metrics).toMatchObject({ gmv_cents: 1000, net_gmv_cents: 1000, refund_cents: 0 });
  });

  it("does not query the service database when MCP admin authorization fails", async () => {
    fixture.allowed = false;
    expect(await callMcp({ time_range: "7d" })).toEqual({ error: "forbidden" });
    expect(fixture.reads).toEqual([]);
  });
});
