// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import list from "@/lib/mcp/tools/store-list-orders";
import {
  orderListInputSchema,
  orderListSchema,
  orderReadErrorSchema,
} from "@/lib/mcp/order-read-contracts.server";

const mocks = vi.hoisted(() => ({ role: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/mcp/tools/_staff", async (original) => ({
  ...(await original<typeof import("@/lib/mcp/tools/_staff")>()),
  requireStaff: mocks.role,
}));
vi.mock("@/lib/store/merchant-orders-query.server", () => ({
  readMerchantOrdersFiltered: mocks.read,
}));

const actor = "11111111-1111-4111-8111-111111111110";
const a = "11111111-1111-4111-8111-111111111113";
const b = "11111111-1111-4111-8111-111111111112";
const lineA = "22222222-2222-4222-8222-222222222221";
const lineB = "22222222-2222-4222-8222-222222222222";
const payA = "33333333-3333-4333-8333-333333333331";
const payB = "33333333-3333-4333-8333-333333333332";
const snapshot = "a".repeat(64);
const time = "2026-11-24T10:00:00.123456Z";
const row = {
  id: a,
  created_at: time,
  status: "paid",
  total_cents: 2500,
  currency: "MYR",
  guest_email: "buyer@example.com",
  shipping_phone: "+60123456789",
  shipping_address: "PRIVATE_ADDRESS",
  tracking_url: "javascript:alert(1)",
  payment_mode: "sandbox",
  order_family: "product_order",
  classification_reason: "Persisted product order lines.",
  order_items: [
    { id: lineA, quantity: 2 },
    { id: lineB, quantity: 3 },
  ],
  payments: [{ id: payA, provider: "hitpay", status: "succeeded", created_at: time }],
};
function page(rows = [row], total = rows.length, offset = 0, limit = 20) {
  return {
    rows,
    total,
    offset,
    limit,
    status_counts: { all: total, paid: total },
    snapshot_fingerprint: snapshot,
    scanned_orders: total,
    server_filtered: true,
    exact: true,
  };
}
async function call(raw: Record<string, unknown> = {}) {
  const input = orderListInputSchema.parse(raw);
  return (await list.handler(
    {
      status: undefined,
      payment_status: undefined,
      since: undefined,
      q: undefined,
      before: undefined,
      ...input,
    },
    {} as never,
  )) as {
    isError?: boolean;
    structuredContent: { orders?: unknown; error?: unknown };
    content: unknown;
  };
}
async function firstCursor() {
  mocks.read.mockResolvedValueOnce(page([row], 2, 0, 1));
  const result = await call({ limit: 1 });
  return orderListSchema.parse(result.structuredContent.orders).next_before!;
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only-order-page-signing-key-not-a-live-token");
  mocks.role.mockResolvedValue({ ok: true, userId: actor, role: "store_manager" });
  mocks.read.mockResolvedValue(page());
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("typed MCP order-list adapter over shared commerce authority", () => {
  it("preserves source filters and classification, reports lines and quantities, masks private fields", async () => {
    const result = await call({ category: "paid_product", payment_mode: "sandbox", q: " buyer " });
    const data = orderListSchema.parse(result.structuredContent.orders);
    expect(data).toMatchObject({
      total: 1,
      offset: 0,
      limit: 20,
      has_more: false,
      next_before: null,
      orders: [
        {
          id: a,
          item_count: 5,
          line_count: 2,
          quantity_count: 5,
          order_family: "product_order",
          payment: { provider: "hitpay", status: "succeeded" },
          fulfilment: { tracking_url: null },
        },
      ],
    });
    expect(JSON.stringify(result)).not.toMatch(
      /PRIVATE_ADDRESS|buyer@example.com|60123456789|javascript:/,
    );
    expect(mocks.read).toHaveBeenCalledWith(
      actor,
      expect.objectContaining({
        category: "paid_product",
        paymentMode: "sandbox",
        search: "buyer",
        offset: 0,
      }),
      { integrity: "mcp" },
    );
  });
  it("requires the current store role before any privileged domain read", async () => {
    mocks.role.mockResolvedValue({ ok: false, code: "forbidden", error: "Staff access required." });
    const result = await call();
    expect(result.isError).toBe(true);
    expect(orderReadErrorSchema.parse(result.structuredContent.error).code).toBe("forbidden");
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("sanitizes guard construction and authority exceptions", async () => {
    mocks.role.mockRejectedValueOnce(new Error("PRIVATE_GUARD_SECRET"));
    expect(JSON.stringify(await call())).not.toContain("PRIVATE_GUARD_SECRET");
    mocks.read.mockRejectedValueOnce(new Error("PRIVATE_DB_SECRET"));
    const result = await call();
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result)).not.toContain("PRIVATE_DB_SECRET");
    expect(result.structuredContent.orders).toBeUndefined();
  });
  it("continues equal-timestamp pages through a signed snapshot-bound offset", async () => {
    const before = await firstCursor();
    mocks.read.mockResolvedValueOnce(page([{ ...row, id: b }], 2, 1, 1));
    const result = orderListSchema.parse(
      (await call({ limit: 1, before })).structuredContent.orders,
    );
    expect(result).toMatchObject({
      count: 1,
      offset: 1,
      has_more: false,
      next_before: null,
      orders: [{ id: b }],
    });
    expect(mocks.read).toHaveBeenLastCalledWith(
      actor,
      expect.objectContaining({ offset: 1, limit: 1 }),
      { integrity: "mcp", expectedSnapshot: snapshot },
    );
  });
  it.each([
    { status: "refunded" },
    { payment_status: "pending" },
    { q: "someone" },
    { since: "2026-11-01T00:00:00Z" },
    { category: "all" },
    { payment_mode: "live" },
    { limit: 2 },
  ])("rejects a changed query before reading: %j", async (changed) => {
    const before = await firstCursor();
    mocks.read.mockClear();
    const result = await call({ limit: 1, before, ...changed });
    expect(result.isError).toBe(true);
    expect(orderReadErrorSchema.parse(result.structuredContent.error).code).toBe("cursor_invalid");
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it.each([
    { userId: b, role: "store_manager" },
    { userId: actor, role: "admin" },
  ])("binds continuation to the current authorized actor and role: %j", async (changed) => {
    const before = await firstCursor();
    mocks.read.mockClear();
    mocks.role.mockResolvedValue({ ok: true, ...changed });
    expect((await call({ limit: 1, before })).isError).toBe(true);
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("rejects expired, altered and legacy cursors without querying", async () => {
    const before = await firstCursor();
    mocks.read.mockClear();
    const decoded = JSON.parse(Buffer.from(before, "base64url").toString("utf8"));
    const altered = Buffer.from(JSON.stringify({ ...decoded, offset: 7 })).toString("base64url");
    const legacy = Buffer.from(JSON.stringify({ v: 1, at: time, id: a })).toString("base64url");
    for (const value of [altered, legacy, before + "="]) {
      expect((await call({ limit: 1, before: value })).isError).toBe(true);
    }
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 15 * 60 * 1000 + 1);
    const expired = await call({ limit: 1, before });
    expect(orderReadErrorSchema.parse(expired.structuredContent.error).code).toBe("cursor_expired");
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("refuses changed datasets and never silently restarts a continuation", async () => {
    const before = await firstCursor();
    mocks.read.mockRejectedValueOnce(
      Object.assign(new Error("PRIVATE_CHANGE"), { code: "read_stale" }),
    );
    const result = await call({ limit: 1, before });
    expect(orderReadErrorSchema.parse(result.structuredContent.error).code).toBe("cursor_stale");
    expect(result.structuredContent.orders).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain("PRIVATE_CHANGE");
  });
  it("refuses cursor/offset ambiguity and out-of-range legacy pages", async () => {
    const before = await firstCursor();
    mocks.read.mockClear();
    expect((await call({ limit: 1, before, offset: 1 })).isError).toBe(true);
    expect(mocks.read).not.toHaveBeenCalled();
    mocks.read.mockResolvedValueOnce(page([], 0, 10));
    expect(
      orderReadErrorSchema.parse((await call({ offset: 10 })).structuredContent.error).code,
    ).toBe("cursor_stale");
  });
  it("separates complete empty orders and absent recorded payments from unavailable evidence", async () => {
    mocks.read.mockResolvedValueOnce(page([]));
    expect(orderListSchema.parse((await call()).structuredContent.orders)).toMatchObject({
      count: 0,
      total: 0,
      has_more: false,
    });
    mocks.read.mockResolvedValueOnce(page([{ ...row, payments: [] }]));
    expect(
      orderListSchema.parse((await call()).structuredContent.orders).orders[0].payment,
    ).toBeNull();
    mocks.read.mockRejectedValueOnce(
      Object.assign(new Error("capped child"), { code: "read_incomplete" }),
    );
    const result = await call();
    expect(result.isError).toBe(true);
    expect(result.structuredContent.orders).toBeUndefined();
  });
  it("selects payment chronology at microsecond precision before the UUID tie-breaker", async () => {
    mocks.read.mockResolvedValueOnce(
      page([
        {
          ...row,
          payments: [
            {
              id: payB,
              provider: "hitpay",
              status: "failed",
              created_at: "2026-11-24T10:00:00.123455Z",
            },
            ...row.payments,
          ],
        },
      ]),
    );
    expect(
      orderListSchema.parse((await call()).structuredContent.orders).orders[0].payment?.status,
    ).toBe("succeeded");
  });
  it("refuses duplicate child identities, malformed payment evidence and quantity overflow", async () => {
    for (const invalid of [
      { ...row, order_items: [row.order_items[0], row.order_items[0]] },
      { ...row, payments: [row.payments[0], row.payments[0]] },
      { ...row, payments: null },
      {
        ...row,
        order_items: [
          { id: lineA, quantity: Number.MAX_SAFE_INTEGER },
          { id: lineB, quantity: 1 },
        ],
      },
    ]) {
      mocks.read.mockResolvedValueOnce(page([invalid as typeof row]));
      const result = await call();
      expect(result.isError).toBe(true);
      expect(result.structuredContent.orders).toBeUndefined();
    }
  });
  it("does not emit an unresumable partial success when signing is unavailable", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    mocks.read.mockResolvedValueOnce(page([row], 2, 0, 1));
    const result = await call({ limit: 1 });
    expect(result.isError).toBe(true);
    expect(result.structuredContent.orders).toBeUndefined();
  });
});
