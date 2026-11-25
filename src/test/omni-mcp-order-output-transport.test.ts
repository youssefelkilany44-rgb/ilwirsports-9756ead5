// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineMcp } from "@lovable.dev/mcp-js";
import { createTanStackMcpHandler } from "@lovable.dev/mcp-js/stacks/tanstack";
import list from "@/lib/mcp/tools/store-list-orders";
import sales from "@/lib/mcp/tools/store-sales-report";
import {
  orderListSchema,
  orderReadErrorSchema,
  salesReportSchema,
} from "@/lib/mcp/order-read-contracts.server";

const services = vi.hoisted(() => ({ list: vi.fn(), sales: vi.fn() }));
vi.mock("@/lib/store-order-ops.server", async (original) => ({
  ...(await original<typeof import("@/lib/store-order-ops.server")>()),
  storeListOrders: services.list,
  storeSalesReport: services.sales,
}));

// Exercise the installed SDK with the actual tool definitions and result
// adapters. Authorization is covered separately by the signed scoped route.
const route = createTanStackMcpHandler(
  defineMcp({
    name: "ilwir-order-output-contract-test",
    title: "Order output contract test",
    version: "1.0.0",
    metrics: false,
    instructions: "Isolated protocol contract checks; no real accounts or writes.",
    tools: [list, sales],
  }),
  { resourcePath: "/mcp" },
);
const emptyOrders = {
  count: 0,
  total: 0,
  offset: 0,
  limit: 20,
  status_counts: { all: 0 },
  scope: "complete operational read",
  search_note: null,
  orders: [],
  scanned_orders: 0,
  has_more: false,
  next_before: null,
  payment_basis: "latest_recorded_payment_not_verified_capture",
  note: "No matching orders.",
};
const emptySales = {
  from: "2026-11-01T00:00:00Z",
  to: "2026-12-01T00:00:00Z",
  statement_at: "2026-11-24T00:00:00Z",
  excluded_mixed_orders: 0,
  excluded_entitlement_orders: 0,
  excluded_unclassified_orders: 0,
  excluded_unpaid_orders: 0,
  money_basis: "captured_payment_ledger_confirmed_refunds_not_bank_payout",
  period_basis: "order_created_at_half_open_cohort_current_ledger_snapshot",
  group_by: "day",
  orders: 0,
  message: "No captured merchandise orders.",
  groups: [],
};
type RpcResult = {
  result?: {
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    tools?: Array<{ name: string; outputSchema?: unknown }>;
  };
  error?: unknown;
};
async function invoke(method: string, params: unknown): Promise<RpcResult> {
  const response = await route({
    request: new Request("https://ilwirsports.app/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  });
  const raw = await response.text();
  expect(response.status, raw.slice(0, 500)).toBe(200);
  return JSON.parse(
    raw.startsWith("event:") || raw.startsWith("data:")
      ? raw
          .split("\n")
          .find((line) => line.startsWith("data:"))!
          .slice(5)
          .trim()
      : raw,
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  services.list.mockResolvedValue({ ok: true, data: emptyOrders });
  services.sales.mockResolvedValue({ ok: true, data: emptySales });
});
describe("installed SDK order output contracts", () => {
  it("advertises concrete schemas for both actual handlers", async () => {
    const body = await invoke("tools/list", {});
    expect(body.error).toBeUndefined();
    expect(body.result?.tools?.map((tool) => [tool.name, Boolean(tool.outputSchema)])).toEqual([
      ["store_list_orders", true],
      ["store_sales_report", true],
    ]);
  });
  it("serializes successful order and empty financial reports against their schemas", async () => {
    const orders = await invoke("tools/call", { name: "store_list_orders", arguments: {} });
    const report = await invoke("tools/call", { name: "store_sales_report", arguments: {} });
    expect(orders.error).toBeUndefined();
    expect(report.error).toBeUndefined();
    expect(orders.result?.isError).not.toBe(true);
    expect(report.result?.isError).not.toBe(true);
    expect(orderListSchema.parse(orders.result?.structuredContent?.orders)).toEqual(emptyOrders);
    expect(salesReportSchema.parse(report.result?.structuredContent?.sales_report)).toEqual(
      emptySales,
    );
  });
  it.each(["store_list_orders", "store_sales_report"])(
    "preserves a typed tool error for %s without requiring a successful payload",
    async (name) => {
      const mock = name === "store_list_orders" ? services.list : services.sales;
      mock.mockResolvedValue({
        ok: false,
        code: "read_incomplete",
        message: "Complete evidence is unavailable.",
      });
      const body = await invoke("tools/call", { name, arguments: {} });
      expect(body.error).toBeUndefined();
      expect(body.result?.isError).toBe(true);
      expect(orderReadErrorSchema.parse(body.result?.structuredContent?.error).code).toBe(
        "read_incomplete",
      );
      expect(Object.keys(body.result?.structuredContent ?? {})).toEqual(["error"]);
    },
  );
  it.each(["store_list_orders", "store_sales_report"])(
    "fails closed on malformed successful data from %s",
    async (name) => {
      const mock = name === "store_list_orders" ? services.list : services.sales;
      mock.mockResolvedValue({ ok: true, data: { PRIVATE_UNVALIDATED_FIELD: "never return" } });
      const body = await invoke("tools/call", { name, arguments: {} });
      expect(body.result?.isError).toBe(true);
      expect(orderReadErrorSchema.safeParse(body.result?.structuredContent?.error).success).toBe(
        true,
      );
      expect(JSON.stringify(body)).not.toContain("PRIVATE_UNVALIDATED_FIELD");
    },
  );
  it.each(["store_list_orders", "store_sales_report"])(
    "sanitizes unexpected service exceptions from %s",
    async (name) => {
      const mock = name === "store_list_orders" ? services.list : services.sales;
      mock.mockRejectedValue(new Error("PRIVATE_BACKEND_EXCEPTION"));
      const body = await invoke("tools/call", { name, arguments: {} });
      expect(body.result?.isError).toBe(true);
      expect(orderReadErrorSchema.parse(body.result?.structuredContent?.error).code).toBe(
        "read_failed",
      );
      expect(JSON.stringify(body)).not.toContain("PRIVATE_BACKEND_EXCEPTION");
    },
  );
});
