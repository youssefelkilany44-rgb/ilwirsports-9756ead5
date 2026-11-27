import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";

type TestOrder = Record<string, unknown> & {
  id: string;
  status: string;
  total_cents: number;
  created_at: string;
  payment_mode?: string | null;
  guest_email?: string | null;
  user_id?: string | null;
};

type TestRefund = Record<string, unknown> & {
  id: string;
  order_id: string;
  amount_cents: number;
  status: string;
  provider_ref: string | null;
  created_at?: string;
};

type TestPayment = Record<string, unknown> & {
  id: string;
  order_id: string;
  status: "succeeded" | "refunded";
  amount_cents: number;
  created_at: string;
};

const state = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, unknown>>>,
  refundReadError: null as { message: string } | null,
  paymentReadError: null as { message: string } | null,
  orderReadError: null as { message: string } | null,
  orderReadErrorAtOffset: null as number | null,
  orderItemsReadError: null as { message: string } | null,
  lowStockReadError: null as { message: string } | null,
  analyticsEventsReadError: null as { message: string } | null,
  analyticsEventsReadErrorAtOffset: null as number | null,
  analyticsEventsOffsets: [] as number[],
  analyticsEventOrderBy: [] as string[],
  storeEventsOffsets: [] as number[],
  storeEventsOrderBy: [] as string[],
  authUsers: [] as Array<{ id: string; email?: string | null }>,
  authReadError: null as { message: string } | null,
  authPageCalls: [] as number[],
  serverMaxRows: 1000,
  repeatPageForTable: null as string | null,
  tableReads: [] as string[],
}));
const uiState = vi.hoisted(() => ({
  search: { range: "7d", mode: "live", version_id: "" },
  query: {
    data: null as unknown,
    isLoading: true,
    error: null as unknown,
    refetch: vi.fn(),
    dataUpdatedAt: 0,
    isFetching: false,
  },
}));

type TestQueryResult = {
  data: Array<Record<string, unknown>> | null;
  error: { message: string } | null;
  count: number | null;
};

type TestQuery = PromiseLike<TestQueryResult> & {
  select: (columns: string, options?: { count?: "exact" }) => TestQuery;
  eq: (column: string, value: unknown) => TestQuery;
  in: (column: string, values: unknown[]) => TestQuery;
  gte: (column: string, value: string) => TestQuery;
  lte: (column: string, value: number) => TestQuery;
  or: (expression: string) => TestQuery;
  order: (column: string, options?: { ascending: boolean }) => TestQuery;
  limit: (count: number) => TestQuery;
  range: (from: number, to: number) => TestQuery;
};

function tableRows(table: string): Array<Record<string, unknown>> {
  state.tableReads.push(table);
  if (table === "user_roles") return [{ role: "admin" }];
  return state.tables[table] ?? [];
}

function queryFor(table: string) {
  const filters: Array<(row: Record<string, unknown>) => boolean> = [];
  let limit = Number.POSITIVE_INFINITY;
  let page: [number, number] | null = null;
  let countRequested = false;
  const query = {
    select: (_columns: string, options?: { count?: "exact" }) => {
      countRequested = options?.count === "exact";
      return query;
    },
    eq: (column: string, value: unknown) => {
      filters.push((row) => row[column] === value);
      return query;
    },
    in: (column: string, values: unknown[]) => {
      filters.push((row) => values.includes(row[column]));
      return query;
    },
    gte: (column: string, value: string) => {
      const min = new Date(value).getTime();
      filters.push((row) => new Date(String(row[column])).getTime() >= min);
      return query;
    },
    lte: (column: string, value: number) => {
      filters.push((row) => Number(row[column]) <= value);
      return query;
    },
    or: (expression: string) => {
      if (table === "orders" && expression.includes("payment_mode.neq.sandbox")) {
        filters.push((row) => row.payment_mode == null || row.payment_mode !== "sandbox");
      }
      return query;
    },
    order: (column: string) => {
      if (table === "analytics_events") state.analyticsEventOrderBy.push(column);
      if (table === "store_events") state.storeEventsOrderBy.push(column);
      return query;
    },
    limit: (count: number) => {
      limit = count;
      return query;
    },
    range: (from: number, to: number) => {
      page = [from, to];
      if (table === "analytics_events") state.analyticsEventsOffsets.push(from);
      if (table === "store_events") state.storeEventsOffsets.push(from);
      return query;
    },
    then: (
      resolve?: ((value: TestQueryResult) => unknown) | null,
      reject?: ((reason: unknown) => unknown) | null,
    ) => {
      const error =
        table === "refund_requests"
          ? state.refundReadError
          : table === "payments"
            ? state.paymentReadError
            : table === "orders" && state.orderReadError
              ? state.orderReadErrorAtOffset === null ||
                (page !== null && page[0] >= state.orderReadErrorAtOffset)
                ? state.orderReadError
                : null
              : table === "order_items"
                ? state.orderItemsReadError
                : table === "product_variants"
                  ? state.lowStockReadError
                  : table === "analytics_events"
                    ? state.analyticsEventsReadError &&
                      (state.analyticsEventsReadErrorAtOffset === null ||
                        (page?.[0] ?? 0) >= state.analyticsEventsReadErrorAtOffset)
                      ? state.analyticsEventsReadError
                      : null
                    : null;
      const rows = tableRows(table).filter((row) => filters.every((filter) => filter(row)));
      const serverMaxRows = [
        "orders",
        "order_items",
        "payments",
        "refund_requests",
        "analytics_events",
        "store_events",
      ].includes(table)
        ? state.serverMaxRows
        : Infinity;
      const pageStart = page ? (table === state.repeatPageForTable ? 0 : page[0]) : 0;
      const data = page
        ? rows.slice(pageStart, Math.min(page[1] + 1, pageStart + serverMaxRows))
        : rows.slice(0, Math.min(limit, serverMaxRows));
      return Promise.resolve({
        data: error ? null : data,
        error,
        count: error || !countRequested ? null : rows.length,
      }).then(resolve ?? undefined, reject ?? undefined);
    },
  } as unknown as TestQuery;
  return query;
}

type FakeServerFnBuilder = {
  middleware: () => FakeServerFnBuilder;
  inputValidator: () => FakeServerFnBuilder;
  handler: (handler: unknown) => { handler: unknown };
};

function fakeServerFnBuilder(): FakeServerFnBuilder {
  const builder: FakeServerFnBuilder = {
    middleware: () => builder,
    inputValidator: () => builder,
    handler: (handler) => ({ handler }),
  };
  return builder;
}

function callServerFn(tool: unknown, input: unknown): Promise<unknown> {
  return (tool as { handler: (args: unknown) => Promise<unknown> }).handler(input);
}

function callMcpTool(tool: unknown, input: unknown, context: unknown): Promise<unknown> {
  return (tool as { handler: (args: unknown, ctx: unknown) => Promise<unknown> }).handler(
    input,
    context,
  );
}

function listAuthUsersPage({ page = 1, perPage = 50 }: { page?: number; perPage?: number } = {}) {
  state.authPageCalls.push(page);
  if (state.authReadError) {
    return Promise.resolve({ data: { users: [] }, error: state.authReadError });
  }
  const from = (page - 1) * perPage;
  return Promise.resolve({
    data: {
      users: state.authUsers.slice(from, from + perPage),
      total: state.authUsers.length,
    },
    error: null,
  });
}

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => fakeServerFnBuilder(),
  useServerFn: () => vi.fn(),
}));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => uiState.query }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({
    ...options,
    useSearch: () => uiState.search,
  }),
  useNavigate: () => vi.fn(),
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => queryFor(table),
    auth: { admin: { listUsers: listAuthUsersPage } },
  },
}));
vi.mock("@/lib/store-admin-permissions", () => ({
  storePermissionsForRoles: () => ({ view: true, edit: true, deploy: true, rollback: true }),
}));
vi.mock("@/lib/store-read-errors", () => ({
  throwIfStoreReadFailed: (result: { error?: { message: string } | null }, label: string) => {
    if (result.error) throw new Error(`${label}: ${result.error.message}`);
  },
}));
vi.mock("@/lib/store/product-payment-rails.server", () => ({ saveProductPaymentRails: vi.fn() }));
vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (tool: unknown) => tool }));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: async () => ({ ok: true, userId: "admin-user" }),
  guardError: (guard: unknown) => guard,
  errorResult: (message: string, code: string) => ({
    isError: true,
    structuredContent: { error: { message, code } },
  }),
  jsonResult: (payload: unknown, resultType: string) => ({
    isError: false,
    resultType,
    structuredContent: payload,
  }),
  supabaseServiceRole: () => ({
    from: (table: string) => queryFor(table),
    auth: { admin: { listUsers: listAuthUsersPage } },
  }),
}));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: async () => ({ ok: true, userId: "staff-user", role: "store_manager" }),
  guardStaffError: (guard: unknown) => guard,
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
}));

import { getStoreAnalytics } from "@/lib/store-admin.functions";
import getStoreAnalyticsTool from "@/lib/mcp/tools/admin-get-store-analytics";
import generatePillarCopyTool from "@/lib/mcp/tools/admin-generate-pillar-copy";
import { Route as AdminStoreAnalyticsRoute } from "@/routes/admin.store.analytics";

const NOW = new Date("2026-11-02T12:00:00.000Z");
const ADMIN_CONTEXT = {
  context: {
    supabase: { from: (table: string) => queryFor(table) },
    userId: "admin-user",
  },
};
const MCP_CONTEXT = {
  isAuthenticated: () => true,
  getToken: () => "admin-token",
  getUserId: () => "admin-user",
};

type AnalyticsMetrics = {
  gmv_cents: number;
  refund_cents: number;
  net_gmv_cents: number;
  aov_cents?: number;
  paid_orders_count?: number;
  sparkline?: number[];
  deltas?: {
    gmv_pct: number | null;
    net_gmv_pct: number | null;
    orders_pct?: number | null;
    aov_pct?: number | null;
  };
};

type McpErrorResult = {
  isError: boolean;
  structuredContent: { error: { code: string; message: string } };
};

function order(
  id: string,
  total_cents: number,
  created_at: string,
  status = "paid",
  payment_mode: string | null = "live",
): TestOrder {
  return { id, status, total_cents, currency: "MYR", created_at, payment_mode, guest_email: null, user_id: "buyer" };
}

function setRevenueFixture() {
  state.tables = {
    orders: [
      order("current-paid", 10_000, "2026-10-31T12:00:00.000Z"),
      order("current-full-refund", 5_000, "2026-11-01T12:00:00.000Z", "refunded"),
      order("current-partial", 6_000, "2026-10-30T12:00:00.000Z"),
      order("current-pending", 5_000, "2026-10-29T12:00:00.000Z"),
      order("current-free", 99_000, "2026-10-29T12:00:00.000Z", "paid", "free"),
      order("current-sandbox", 199_000, "2026-10-28T12:00:00.000Z", "paid", "sandbox"),
      order("previous-paid", 8_000, "2026-10-23T12:00:00.000Z"),
      order("previous-partial", 4_000, "2026-10-22T12:00:00.000Z"),
      order("previous-full-refund", 7_000, "2026-10-20T12:00:00.000Z", "refunded"),
    ] satisfies TestOrder[],
    payments: [
      {
        id: "pay-current-paid",
        order_id: "current-paid",
        status: "succeeded",
        amount_cents: 10_000,

        currency: "MYR",
        created_at: "2026-10-31T12:01:00.000Z",
      },
      {
        id: "pay-current-full",
        order_id: "current-full-refund",
        status: "refunded",
        amount_cents: 4_000,

        currency: "MYR",
        created_at: "2026-11-01T12:01:00.000Z",
      },
      {
        id: "pay-current-partial",
        order_id: "current-partial",
        status: "succeeded",
        amount_cents: 6_000,

        currency: "MYR",
        created_at: "2026-10-30T12:01:00.000Z",
      },
      {
        id: "pay-current-pending",
        order_id: "current-pending",
        status: "succeeded",
        amount_cents: 5_000,

        currency: "MYR",
        created_at: "2026-10-29T12:01:00.000Z",
      },
      {
        id: "pay-previous-paid",
        order_id: "previous-paid",
        status: "succeeded",
        amount_cents: 8_000,

        currency: "MYR",
        created_at: "2026-10-23T12:01:00.000Z",
      },
      {
        id: "pay-previous-partial",
        order_id: "previous-partial",
        status: "succeeded",
        amount_cents: 4_000,

        currency: "MYR",
        created_at: "2026-10-22T12:01:00.000Z",
      },
      {
        id: "pay-previous-full",
        order_id: "previous-full-refund",
        status: "refunded",
        amount_cents: 7_000,

        currency: "MYR",
        created_at: "2026-10-20T12:01:00.000Z",
      },
    ] satisfies TestPayment[],
    refund_requests: [
      {
        id: "refund-current-full-part-1",
        order_id: "current-full-refund",
        amount_cents: 1_500,
        status: "refunded",
        provider_ref: "refund-current-full-part-1",
        idempotency_key: "refund-current-full-part-1-key",
        created_at: "2026-11-01T13:00:00.000Z",
      },
      {
        id: "refund-current-full-part-2",
        order_id: "current-full-refund",
        amount_cents: 2_500,
        status: "refunded",
        provider_ref: "refund-current-full-part-2",
        idempotency_key: "refund-current-full-part-2-key",
        created_at: "2026-11-01T13:00:00.000Z",
      },
      {
        id: "refund-current-partial-part-1",
        order_id: "current-partial",
        amount_cents: 700,
        status: "refunded",
        provider_ref: "refund-current-partial-part-1",
        idempotency_key: "refund-current-partial-part-1-key",
        created_at: "2026-10-30T13:00:00.000Z",
      },
      {
        id: "refund-current-partial-part-2",
        order_id: "current-partial",
        amount_cents: 300,
        status: "refunded",
        provider_ref: "refund-current-partial-part-2",
        idempotency_key: "refund-current-partial-part-2-key",
        created_at: "2026-10-30T13:00:00.000Z",
      },
      {
        id: "refund-current-pending-processing",
        order_id: "current-pending",
        amount_cents: 2_000,
        status: "processing",
        provider_ref: null,
        created_at: "2026-10-29T13:00:00.000Z",
      },
      {
        id: "refund-current-pending-failed",
        order_id: "current-pending",
        amount_cents: 500,
        status: "failed",
        provider_ref: null,
        created_at: "2026-10-29T14:00:00.000Z",
      },
      {
        id: "refund-previous-partial",
        order_id: "previous-partial",
        amount_cents: 1_000,
        status: "refunded",
        provider_ref: "refund-previous-partial",
        idempotency_key: "refund-previous-partial-key",
        created_at: "2026-11-02T11:00:00.000Z",
      },
      {
        id: "refund-previous-full",
        order_id: "previous-full-refund",
        amount_cents: 7_000,
        status: "refunded",
        provider_ref: "refund-previous-full",
        idempotency_key: "refund-previous-full-key",
        created_at: "2026-10-21T13:00:00.000Z",
      },
    ] satisfies TestRefund[],
    preview_orders: [],
    store_versions: [],
    order_items: [],
    product_variants: [],
    store_events: [],
    analytics_events: [],
  };
  state.refundReadError = null;
  state.paymentReadError = null;
  state.orderReadError = null;
  state.orderReadErrorAtOffset = null;
  state.orderItemsReadError = null;
  state.lowStockReadError = null;
  state.analyticsEventsReadError = null;
  state.analyticsEventsReadErrorAtOffset = null;
  state.analyticsEventsOffsets.length = 0;
  state.analyticsEventOrderBy.length = 0;
  state.storeEventsOffsets.length = 0;
  state.storeEventsOrderBy.length = 0;
  state.authUsers = [];
  state.authReadError = null;
  state.authPageCalls.length = 0;
  state.serverMaxRows = 1000;
  state.repeatPageForTable = null;
  state.tableReads.length = 0;
}

function setGuestConversionFixture() {
  state.tables = {
    orders: [
      {
        ...order("guest-order", 3_000, "2026-11-01T12:00:00.000Z"),
        user_id: null,
        guest_email: "guest@example.test",
      },
    ],
    payments: [
      {
        id: "guest-order-payment",
        order_id: "guest-order",
        status: "succeeded",
        amount_cents: 3_000,

        currency: "MYR",
        created_at: "2026-11-01T12:01:00.000Z",
      },
    ],
    refund_requests: [],
    preview_orders: [],
    store_versions: [],
    order_items: [],
    product_variants: [],
    store_events: [],
    analytics_events: [],
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubEnv("OPENAI_API_KEY", "");
  vi.stubEnv("LOVABLE_API_KEY", "");
  vi.stubGlobal("fetch", vi.fn());
  uiState.search = { range: "7d", mode: "live", version_id: "" };
  uiState.query = {
    data: null,
    isLoading: true,
    error: null,
    refetch: vi.fn(),
    dataUpdatedAt: 0,
    isFetching: false,
  };
  setRevenueFixture();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("R028-15 store refund analytics", () => {
  it("paginates beyond the server row cap and reads items for every paid order in UI and MCP", async () => {
    const orders = Array.from({ length: 5_001 }, (_, index) =>
      order(`large-order-${String(index).padStart(5, "0")}`, 100, "2026-11-01T12:00:00.000Z"),
    );
    state.tables = {
      orders,
      payments: orders.map((item) => ({
        id: `pay-${item.id}`,
        order_id: item.id,
        status: "succeeded",
        amount_cents: 100,

        currency: "MYR",
        created_at: "2026-11-01T12:01:00.000Z",
      })),
      refund_requests: [],
      order_items: orders.map((item) => ({
        id: `item-${item.id}`,
        order_id: item.id,
        product_title: "Synthetic item",
        quantity: 1,
        unit_price_cents: 100,
      })),
      preview_orders: [],
      store_versions: [],
      product_variants: [],
      store_events: [],
      analytics_events: [],
    };

    const uiResult = await callServerFn(getStoreAnalytics, {
      data: { time_range: "all" },
      ...ADMIN_CONTEXT,
    });
    const mcpResult = await callMcpTool(getStoreAnalyticsTool, { time_range: "all" }, MCP_CONTEXT);
    const uiMetrics = (uiResult as { metrics: AnalyticsMetrics }).metrics;
    const mcpMetrics = (mcpResult as { structuredContent: { metrics: AnalyticsMetrics } })
      .structuredContent.metrics;

    expect(uiMetrics).toMatchObject({
      gmv_cents: 500_100,
      paid_revenue_orders: 5_001,
      units_sold: 5_001,
      units_per_transaction: 1,
      top_products: [{ title: "Synthetic item", units: 5_001, revenue_cents: 500_100 }],
    });
    expect(mcpMetrics).toMatchObject({
      gmv_cents: 500_100,
      paid_orders_count: 5_001,
      units_sold: 5_001,
      units_per_transaction: 1,
    });
  });

  it("reads every revenue source when the server caps each range at three rows", async () => {
    const orders = Array.from({ length: 8 }, (_, index) =>
      order(`small-cap-order-${index}`, 100, "2026-11-01T12:00:00.000Z"),
    );
    state.serverMaxRows = 3;
    state.tables = {
      orders,
      payments: orders.map((item) => ({
        id: `pay-${item.id}`,
        order_id: item.id,
        status: "succeeded",
        amount_cents: 100,

        currency: "MYR",
        created_at: "2026-11-01T12:01:00.000Z",
      })),
      refund_requests: [],
      order_items: orders.map((item) => ({
        id: `item-${item.id}`,
        order_id: item.id,
        product_title: "Three-row cap item",
        quantity: 1,
        unit_price_cents: 100,
      })),
      preview_orders: [],
      store_versions: [],
      product_variants: [],
      store_events: [],
      analytics_events: [],
    };

    const uiResult = await callServerFn(getStoreAnalytics, {
      data: { time_range: "all" },
      ...ADMIN_CONTEXT,
    });
    const mcpResult = await callMcpTool(getStoreAnalyticsTool, { time_range: "all" }, MCP_CONTEXT);
    const uiMetrics = (uiResult as { metrics: AnalyticsMetrics }).metrics;
    const mcpMetrics = (mcpResult as { structuredContent: { metrics: AnalyticsMetrics } })
      .structuredContent.metrics;

    expect(uiMetrics).toMatchObject({ gmv_cents: 800, paid_revenue_orders: 8, units_sold: 8 });
    expect(mcpMetrics).toMatchObject({ gmv_cents: 800, paid_orders_count: 8, units_sold: 8 });
  });

  it("fails closed when a later order-item page repeats the same row IDs in UI and MCP", async () => {
    state.serverMaxRows = 3;
    state.repeatPageForTable = "order_items";
    state.tables.orders = [order("repeated-item-order", 100, "2026-11-01T12:00:00.000Z")];
    state.tables.payments = [
      {
        id: "pay-repeated-item-order",
        order_id: "repeated-item-order",
        status: "succeeded",
        amount_cents: 100,

        currency: "MYR",
        created_at: "2026-11-01T12:01:00.000Z",
      },
    ];
    state.tables.refund_requests = [];
    state.tables.order_items = Array.from({ length: 4 }, (_, index) => ({
      id: `repeated-item-${index}`,
      order_id: "repeated-item-order",
      product_title: "Synthetic item",
      quantity: 1,
      unit_price_cents: 25,
    }));

    await expect(
      callServerFn(getStoreAnalytics, { data: { time_range: "7d" }, ...ADMIN_CONTEXT }),
    ).rejects.toThrow(/duplicate row id/i);
    const mcp = (await callMcpTool(
      getStoreAnalyticsTool,
      { time_range: "7d" },
      MCP_CONTEXT,
    )) as McpErrorResult;
    expect(mcp.isError).toBe(true);
    expect(mcp.structuredContent.error.message).toMatch(/duplicate row id/i);
  });

  it("returns unknown for a positive live paid order with no captured payment in UI and MCP", async () => {
    state.tables.orders = [order("paid-without-capture", 2_500, "2026-11-01T12:00:00.000Z")];
    state.tables.payments = [];
    state.tables.refund_requests = [];
    state.tables.order_items = [];

    await expect(
      callServerFn(getStoreAnalytics, { data: { time_range: "7d" }, ...ADMIN_CONTEXT }),
    ).rejects.toThrow(/active paid order.*missing.*captured amount/i);

    const mcp = (await callMcpTool(
      getStoreAnalyticsTool,
      { time_range: "7d" },
      MCP_CONTEXT,
    )) as McpErrorResult;
    expect(mcp.isError).toBe(true);
    expect(mcp.structuredContent.error.code).toBe("analytics_unverified_refunds");
    expect(mcp.structuredContent.error.message).toMatch(
      /active paid order.*missing.*captured amount/i,
    );
  });

  it("fails closed when a later live-order page cannot be read in UI and MCP", async () => {
    state.tables.orders = Array.from({ length: 1_001 }, (_, index) =>
      order(`paged-order-${index}`, 100, "2026-11-01T12:00:00.000Z"),
    );
    state.orderReadError = { message: "second order page unavailable" };
    state.orderReadErrorAtOffset = 1_000;

    await expect(
      callServerFn(getStoreAnalytics, { data: { time_range: "all" }, ...ADMIN_CONTEXT }),
    ).rejects.toThrow(/second order page unavailable/i);
    const mcp = (await callMcpTool(
      getStoreAnalyticsTool,
      { time_range: "all" },
      MCP_CONTEXT,
    )) as McpErrorResult;
    expect(mcp.isError).toBe(true);
    expect(mcp.structuredContent.error.message).toMatch(/second order page unavailable/i);
  });

  it("surfaces paid-item and low-stock read failures through UI and MCP", async () => {
    state.orderItemsReadError = { message: "paid item read failed" };
    await expect(
      callServerFn(getStoreAnalytics, { data: { time_range: "7d" }, ...ADMIN_CONTEXT }),
    ).rejects.toThrow(/paid item read failed/i);
    const paidItemsFailure = (await callMcpTool(
      getStoreAnalyticsTool,
      { time_range: "7d" },
      MCP_CONTEXT,
    )) as McpErrorResult;
    expect(paidItemsFailure.isError).toBe(true);
    expect(paidItemsFailure.structuredContent.error.message).toMatch(/paid item read failed/i);

    setRevenueFixture();
    state.lowStockReadError = { message: "low stock read failed" };
    await expect(
      callServerFn(getStoreAnalytics, { data: { time_range: "7d" }, ...ADMIN_CONTEXT }),
    ).rejects.toThrow(/low stock read failed/i);
    const lowStockFailure = (await callMcpTool(
      getStoreAnalyticsTool,
      { time_range: "7d" },
      MCP_CONTEXT,
    )) as McpErrorResult;
    expect(lowStockFailure.isError).toBe(true);
    expect(lowStockFailure.structuredContent.error.message).toMatch(/low stock read failed/i);
  });

  it("uses confirmed ledger amounts once and keeps UI/MCP current and prior periods in parity", async () => {
    const uiResult = await callServerFn(getStoreAnalytics, {
      data: { time_range: "7d" },
      ...ADMIN_CONTEXT,
    });
    const mcpResult = await callMcpTool(getStoreAnalyticsTool, { time_range: "7d" }, MCP_CONTEXT);
    const uiMetrics = (uiResult as { metrics: AnalyticsMetrics }).metrics;
    const mcpPayload = (
      mcpResult as {
        structuredContent: { metrics: AnalyticsMetrics; deltas: AnalyticsMetrics["deltas"] };
      }
    ).structuredContent;
    const mcpMetrics = mcpPayload.metrics;

    expect(uiMetrics).toMatchObject({
      gmv_cents: 25_000,
      refund_cents: 5_000,
      net_gmv_cents: 20_000,
      paid_revenue_orders: 3,
      aov_cents: 7_000,
    });
    expect(mcpMetrics).toMatchObject({
      gmv_cents: 25_000,
      refund_cents: 5_000,
      net_gmv_cents: 20_000,
      paid_orders_count: 3,
      aov_cents: 7_000,
    });
    expect(mcpMetrics).toMatchObject({
      gmv_cents: uiMetrics.gmv_cents,
      refund_cents: uiMetrics.refund_cents,
      net_gmv_cents: uiMetrics.net_gmv_cents,
    });
    expect(uiMetrics.deltas).toMatchObject({
      gmv_pct: 31.6,
      net_gmv_pct: 81.8,
      orders_pct: 50,
      aov_pct: 16.7,
    });
    expect(mcpPayload.deltas).toMatchObject({
      gmv_pct: 31.6,
      net_gmv_pct: 81.8,
      orders_pct: 50,
      aov_pct: 16.7,
    });
    expect(uiMetrics.sparkline?.reduce((sum, amount) => sum + amount, 0)).toBe(25_000);
    expect(state.tableReads).toContain("refund_requests");
    expect(state.tableReads).toContain("payments");
  });

  it("paginates exact-count funnel events beyond a three-row server cap in UI and MCP", async () => {
    const counts = {
      store_view: 5,
      cart_add: 3,
      checkout_start: 2,
      payment_success: 1,
      payment_failure: 1,
    };
    state.tables.analytics_events = Object.entries(counts).flatMap(([name, count]) =>
      Array.from({ length: count }, (_, index) => ({
        id: `${name}-${index}`,
        name,
        created_at: "2026-11-01T12:00:00.000Z",
        props: { mode: "live" },
      })),
    );
    state.tables.store_events = ["checkout_start", "payment_success", "payment_failure"].flatMap(
      (event) =>
        Array.from({ length: counts[event as keyof typeof counts] }, (_, index) => ({
          id: `money-${event}-${index}`,
          event,
          mode: "live",
          version_id: null,
          user_id: null,
          amount_cents: null,
          created_at: "2026-11-01T12:00:00.000Z",
        })),
    );
    state.serverMaxRows = 3;

    const uiResult = await callServerFn(getStoreAnalytics, {
      data: { time_range: "all" },
      ...ADMIN_CONTEXT,
    });
    const mcpResult = await callMcpTool(getStoreAnalyticsTool, { time_range: "all" }, MCP_CONTEXT);
    const uiFunnel = (uiResult as { funnel: { live: Record<string, number> } }).funnel.live;
    const mcpFunnel = (mcpResult as { structuredContent: { funnel: Record<string, number> } })
      .structuredContent.funnel;

    expect(uiFunnel).toMatchObject({
      views: 5,
      cart_add: 3,
      checkout_start: 2,
      payment_success: 1,
      payment_failure: 1,
    });
    expect(mcpFunnel).toMatchObject({
      store_view: 5,
      cart_add: 3,
      checkout_start: 2,
      payment_success: 1,
      payment_failure: 1,
    });
    expect(state.analyticsEventsOffsets).toEqual([0, 3, 6, 9, 0, 3, 6, 9]);
    expect(state.analyticsEventOrderBy).toEqual(
      Array.from({ length: 8 }, () => ["created_at", "id"]).flat(),
    );
  });

  it("uses the authoritative paged store ledger for checkout and payments in UI and MCP", async () => {
    // Client events can be stale or spoofed. Neither surface may call them paid orders.
    state.tables.analytics_events = [
      ...Array.from({ length: 5 }, (_, index) => ({
        id: `client-checkout-${index}`,
        name: "checkout_start",
        props: { mode: "live" },
        created_at: "2026-11-01T12:00:00.000Z",
      })),
      ...Array.from({ length: 4 }, (_, index) => ({
        id: `client-payment-${index}`,
        name: "payment_success",
        props: { mode: "live" },
        created_at: "2026-11-01T12:00:00.000Z",
      })),
    ];
    state.tables.store_events = [
      "checkout_start",
      "checkout_start",
      "payment_success",
      "payment_failure",
    ].map((event, index) => ({
      id: `server-money-${index}`,
      event,
      mode: "live",
      version_id: null,
      user_id: null,
      amount_cents: null,
      created_at: "2026-11-01T12:00:00.000Z",
    }));
    state.serverMaxRows = 3;

    const uiResult = await callServerFn(getStoreAnalytics, {
      data: { time_range: "all" },
      ...ADMIN_CONTEXT,
    });
    const mcpResult = await callMcpTool(getStoreAnalyticsTool, { time_range: "all" }, MCP_CONTEXT);
    const ui = (uiResult as { funnel: { live: Record<string, number> } }).funnel.live;
    const mcp = (mcpResult as { structuredContent: { funnel: Record<string, number> } })
      .structuredContent.funnel;

    expect(ui).toMatchObject({ checkout_start: 2, payment_success: 1, payment_failure: 1 });
    expect(mcp).toMatchObject({ checkout_start: 2, payment_success: 1, payment_failure: 1 });
    expect(state.storeEventsOffsets).toEqual([0, 3, 0, 3]);
    expect(state.storeEventsOrderBy).toEqual(
      Array.from({ length: 4 }, () => ["created_at", "id"]).flat(),
    );
  });

  it("does not mix preview activity into the MCP live funnel", async () => {
    const timestamp = "2026-11-01T12:00:00.000Z";
    state.tables.analytics_events = [
      { id: "live-store", name: "store_view", props: { mode: "live" }, created_at: timestamp },
      { id: "preview-store", name: "store_view", props: { mode: "preview" }, created_at: timestamp },
    ];
    state.tables.store_events = [
      { id: "live-checkout", event: "checkout_start", mode: "live", created_at: timestamp },
      { id: "preview-checkout", event: "checkout_start", mode: "preview", created_at: timestamp },
      { id: "live-paid", event: "payment_success", mode: "live", created_at: timestamp },
      { id: "preview-paid", event: "payment_success", mode: "preview", created_at: timestamp },
    ];

    const uiResult = await callServerFn(getStoreAnalytics, {
      data: { time_range: "all" },
      ...ADMIN_CONTEXT,
    });
    const mcpResult = await callMcpTool(getStoreAnalyticsTool, { time_range: "all" }, MCP_CONTEXT);
    const ui = (uiResult as {
      funnel: { live: Record<string, number>; preview: Record<string, number> };
    }).funnel;
    const mcp = (mcpResult as {
      structuredContent: {
        funnel: Record<string, number>;
        preview_funnel: Record<string, number>;
      };
    }).structuredContent;

    expect(ui.live).toMatchObject({ views: 1, checkout_start: 1, payment_success: 1 });
    expect(ui.preview).toMatchObject({ views: 1, checkout_start: 1, payment_success: 1 });
    expect(mcp.funnel).toMatchObject({
      store_view: 1,
      checkout_start: 1,
      payment_success: 1,
    });
    expect(mcp.preview_funnel).toMatchObject({
      store_view: 1,
      checkout_start: 1,
      payment_success: 1,
    });
  });

  it("paginates auth users past the first thousand and keeps UI/MCP guest conversion in parity", async () => {
    setGuestConversionFixture();
    state.authUsers = Array.from({ length: 1001 }, (_, index) => ({
      id: `auth-user-${index}`,
      email: `user-${index}@example.test`,
    }));
    state.authUsers[1000].email = " GUEST@example.test ";

    const uiResult = await callServerFn(getStoreAnalytics, {
      data: { time_range: "7d" },
      ...ADMIN_CONTEXT,
    });
    const mcpResult = await callMcpTool(getStoreAnalyticsTool, { time_range: "7d" }, MCP_CONTEXT);
    const uiGuestRegistration = (
      uiResult as {
        metrics: {
          guest_registered: {
            state: string;
            total_guest_emails: number;
            registered_count: number | null;
            conversion_pct: number | null;
          };
        };
      }
    ).metrics.guest_registered;
    const mcpGuestRegistration = (
      mcpResult as {
        structuredContent: {
          guest_registered: {
            state: string;
            unique_guest_emails: number;
            registered_count: number | null;
            conversion_pct: number | null;
          };
        };
      }
    ).structuredContent.guest_registered;

    expect(uiGuestRegistration).toMatchObject({
      state: "available",
      total_guest_emails: 1,
      registered_count: 1,
      conversion_pct: 100,
    });
    expect(mcpGuestRegistration).toMatchObject({
      state: "available",
      unique_guest_emails: 1,
      registered_count: 1,
      conversion_pct: 100,
    });
    expect(state.authPageCalls).toEqual([1, 2, 1, 2]);
    expect(JSON.stringify(uiResult)).not.toContain("guest@example.test");
    expect(JSON.stringify(mcpResult)).not.toContain("guest@example.test");
  });

  it("marks guest conversion unavailable in both APIs when the auth directory read fails", async () => {
    vi.setSystemTime(new Date(NOW.getTime() + 5 * 60_000 + 1));
    setGuestConversionFixture();
    state.authReadError = { message: "private-user@example.test auth request failed" };

    const uiResult = await callServerFn(getStoreAnalytics, {
      data: { time_range: "7d" },
      ...ADMIN_CONTEXT,
    });
    const mcpResult = await callMcpTool(getStoreAnalyticsTool, { time_range: "7d" }, MCP_CONTEXT);
    const uiGuestRegistration = (
      uiResult as {
        metrics: {
          guest_registered: {
            state: string;
            total_guest_emails: number;
            registered_count: number | null;
            conversion_pct: number | null;
          };
        };
      }
    ).metrics.guest_registered;
    const mcpGuestRegistration = (
      mcpResult as {
        structuredContent: {
          guest_registered: {
            state: string;
            unique_guest_emails: number;
            registered_count: number | null;
            conversion_pct: number | null;
          };
        };
      }
    ).structuredContent.guest_registered;

    expect(uiGuestRegistration).toEqual({
      state: "unavailable",
      total_guest_emails: 1,
      registered_count: null,
      conversion_pct: null,
    });
    expect(mcpGuestRegistration).toEqual({
      state: "unavailable",
      unique_guest_emails: 1,
      registered_count: null,
      conversion_pct: null,
    });
    expect(JSON.stringify(uiResult)).not.toContain("private-user@example.test");
    expect(JSON.stringify(mcpResult)).not.toContain("private-user@example.test");
  });

  it("fails closed in UI and MCP when a later funnel-event page is unreadable", async () => {
    state.analyticsEventsReadError = { message: "private-user@example.test event read failed" };
    state.analyticsEventsReadErrorAtOffset = 3;
    state.serverMaxRows = 3;
    state.tables.analytics_events = Array.from({ length: 6 }, (_, index) => ({
      id: `event-${index}`,
      name: "store_view",
      created_at: "2026-11-01T12:00:00.000Z",
      props: { mode: "live" },
    }));

    const uiError = await callServerFn(getStoreAnalytics, {
      data: { time_range: "7d" },
      ...ADMIN_CONTEXT,
    }).catch((error: unknown) => error);
    const mcp = (await callMcpTool(
      getStoreAnalyticsTool,
      { time_range: "7d" },
      MCP_CONTEXT,
    )) as McpErrorResult;

    expect(uiError).toBeInstanceOf(Error);
    const uiErrorMessage = uiError instanceof Error ? uiError.message : String(uiError);
    expect(uiErrorMessage).toMatch(/could not read store funnel events.*retry/i);
    expect(uiErrorMessage).not.toContain("private-user@example.test");
    expect(mcp.isError).toBe(true);
    expect(mcp.structuredContent.error.code).toBe("analytics_read_failed");
    expect(mcp.structuredContent.error.message).toMatch(/store funnel events.*retry/i);
    expect(mcp.structuredContent.error.message).not.toContain("private-user@example.test");
    expect(state.analyticsEventsOffsets).toEqual([0, 3, 0, 3]);
  });

  it("surfaces an unreadable refund ledger through both admin boundaries", async () => {
    state.refundReadError = { message: "refund ledger unavailable" };

    await expect(
      callServerFn(getStoreAnalytics, { data: { time_range: "7d" }, ...ADMIN_CONTEXT }),
    ).rejects.toThrow(/refund ledger unavailable/i);

    const mcp = (await callMcpTool(
      getStoreAnalyticsTool,
      { time_range: "7d" },
      MCP_CONTEXT,
    )) as McpErrorResult;
    expect(mcp.isError).toBe(true);
    expect(mcp.structuredContent.error.code).toMatch(/analytics_read_failed|refund/i);
    expect(mcp.structuredContent.error.message).toMatch(/refund ledger unavailable/i);
  });

  it("surfaces captured-payment read errors through both admin boundaries", async () => {
    state.paymentReadError = { message: "captured payments unavailable" };

    await expect(
      callServerFn(getStoreAnalytics, { data: { time_range: "7d" }, ...ADMIN_CONTEXT }),
    ).rejects.toThrow(/captured payments unavailable/i);

    const mcp = (await callMcpTool(
      getStoreAnalyticsTool,
      { time_range: "7d" },
      MCP_CONTEXT,
    )) as McpErrorResult;
    expect(mcp.isError).toBe(true);
    expect(mcp.structuredContent.error.code).toBe("analytics_read_failed");
    expect(mcp.structuredContent.error.message).toMatch(/captured payments unavailable/i);
  });

  it("does not infer refund cents for a legacy refunded order with no confirmed ledger record", async () => {
    state.tables.orders = [
      order("legacy-refunded", 12_345, "2026-11-01T12:00:00.000Z", "refunded"),
      order("legacy-payment-only", 5_000, "2026-11-01T11:00:00.000Z"),
    ];
    state.tables.payments = [
      {
        id: "pay-legacy-only",
        order_id: "legacy-payment-only",
        status: "refunded",
        amount_cents: 5_000,

        currency: "MYR",
        created_at: "2026-11-01T11:01:00.000Z",
      },
    ];
    state.tables.refund_requests = [];

    await expect(
      callServerFn(getStoreAnalytics, { data: { time_range: "7d" }, ...ADMIN_CONTEXT }),
    ).rejects.toThrow(/refund.*unknown|legacy|confirmed ledger/i);

    const mcp = (await callMcpTool(
      getStoreAnalyticsTool,
      { time_range: "7d" },
      MCP_CONTEXT,
    )) as McpErrorResult;
    expect(mcp.isError).toBe(true);
    expect(mcp.structuredContent.error.message).toMatch(/refund.*unknown|legacy|confirmed ledger/i);
  });

  it("returns unknown for an ambiguous provider outcome instead of treating it as no refund", async () => {
    state.tables.refund_requests.push({
      id: "refund-current-pending-unverified",
      order_id: "current-pending",
      amount_cents: 700,
      status: "UNVERIFIED",
      provider_ref: "provider-outcome-unknown",
      created_at: "2026-10-29T15:00:00.000Z",
    });

    await expect(
      callServerFn(getStoreAnalytics, { data: { time_range: "7d" }, ...ADMIN_CONTEXT }),
    ).rejects.toThrow(/refund analytics are unknown|unverified/i);

    const mcp = (await callMcpTool(
      getStoreAnalyticsTool,
      { time_range: "7d" },
      MCP_CONTEXT,
    )) as McpErrorResult;
    expect(mcp.isError).toBe(true);
    expect(mcp.structuredContent.error.code).toBe("analytics_unverified_refunds");
  });

  it("renders capture-reconciliation failure as unavailable, even with older data cached", () => {
    uiState.query = {
      data: {
        metrics: {
          gmv_cents: 10_000,
          net_gmv_cents: 9_000,
          refund_cents: 1_000,
          aov_cents: 10_000,
          units_per_transaction: 1,
          paid_revenue_orders: 1,
          units_sold: 1,
          sparkline: [10_000, 0],
          top_products: [],
          low_stock: [],
          guest_registered: {},
          deltas: {},
        },
        funnel: { live: {}, preview: {} },
        orders: { live: {}, preview: {} },
        version_funnel: [],
        versions: [],
      },
      isLoading: false,
      error: new Error(
        "Refund analytics are unknown: 1 active paid order has a missing captured amount versus order total.",
      ),
      refetch: vi.fn(),
      dataUpdatedAt: NOW.getTime() - 60_000,
      isFetching: false,
    };

    const AnalyticsPage = (
      AdminStoreAnalyticsRoute as unknown as {
        component: React.ComponentType;
      }
    ).component;
    render(React.createElement(AnalyticsPage));

    expect(screen.getByTestId("store-analytics-unavailable")).toBeInTheDocument();
    expect(screen.getByText("Store analytics unavailable")).toBeInTheDocument();
    expect(screen.queryByText("GMV (Gross)")).not.toBeInTheDocument();
    expect(screen.queryByText("Net GMV")).not.toBeInTheDocument();
    expect(screen.queryByText(/vs prev/i)).not.toBeInTheDocument();
    expect(screen.queryByText("RM 100.00")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
  });

  it("renders an unavailable guest conversion without coercing null values to zero", () => {
    const emptyFunnel = {
      views: 0,
      cart_add: 0,
      checkout_start: 0,
      payment_success: 0,
      payment_failure: 0,
      conversion_pct: 0,
      checkout_completion_pct: 0,
    };
    const emptyOrders = { orders: 1, revenue_cents: 0, paid_orders: 0, units_sold: 0 };
    uiState.query = {
      data: {
        metrics: {
          gmv_cents: 0,
          net_gmv_cents: 0,
          refund_cents: 0,
          aov_cents: 0,
          units_per_transaction: 0,
          paid_revenue_orders: 0,
          units_sold: 0,
          sparkline: [0, 0],
          top_products: [],
          low_stock: [],
          guest_registered: {
            state: "unavailable",
            total_guest_emails: 1,
            registered_count: null,
            conversion_pct: null,
          },
          deltas: {},
        },
        funnel: { live: emptyFunnel, preview: emptyFunnel },
        orders: { live: emptyOrders, preview: emptyOrders },
        guest_vs_authed: {
          guest: { checkout_start: 0, payment_success: 0 },
          authed: { checkout_start: 0, payment_success: 0 },
          guest_conversion_pct: 0,
          authed_conversion_pct: 0,
        },
        version_funnel: [],
        versions: [],
      },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
      dataUpdatedAt: NOW.getTime(),
      isFetching: false,
    };

    const AnalyticsPage = (
      AdminStoreAnalyticsRoute as unknown as {
        component: React.ComponentType;
      }
    ).component;
    render(React.createElement(AnalyticsPage));

    const guestCard = screen.getByTestId("guest-registration-kpi");
    expect(within(guestCard).getByText("Unavailable")).toBeInTheDocument();
    expect(within(guestCard).getByText(/auth directory unavailable/i)).toBeInTheDocument();
    expect(within(guestCard).queryByText("0%")).not.toBeInTheDocument();
    expect(within(guestCard).queryByText(/0 of 1 converted/i)).not.toBeInTheDocument();
  });
});

describe("R028-15 deterministic pillar-copy fallback", () => {
  it("uses only supplied details, avoids invented product properties, and still requires owner approval", async () => {
    const result = (await callMcpTool(
      generatePillarCopyTool,
      {
        product_title: "Training Top",
        category: "training apparel",
        raw_specs: { color: "graphite", fit: "regular" },
      },
      MCP_CONTEXT,
    )) as {
      structuredContent: {
        copy: { headline: string; short_summary: string; bullet_highlights: string[] };
        requires_owner_approval: boolean;
        persisted: boolean;
        note: string;
      };
    };
    const copy = result.structuredContent.copy;
    const productClaims = [copy.headline, copy.short_summary, ...copy.bullet_highlights].join(" ");

    expect(result.structuredContent.requires_owner_approval).toBe(true);
    expect(result.structuredContent.persisted).toBe(false);
    expect(productClaims).toContain("graphite");
    expect(productClaims).toContain("regular");
    expect(productClaims).not.toMatch(
      /engineered|breathab|reinforced|seam integrity|withstand|durability|prayer-ready|compression|manufacturer measurements|synthetic/i,
    );
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });
});
