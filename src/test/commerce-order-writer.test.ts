import { beforeEach, expect, it, vi } from "vitest";
import { calculateCommerceQuote, hashCommerceQuote } from "@/lib/commerce-quote";
import { createQuotedOrder } from "@/lib/commerce-order.server";

const state = vi.hoisted(() => ({ resolve: vi.fn(), persist: vi.fn(), rpc: vi.fn(), from: vi.fn(), calls: [] as any[], quote: null as any, itemError: false }));
vi.mock("@/lib/commerce-quote.server", () => ({ resolveCommerceQuote: state.resolve, persistCommerceQuote: state.persist }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: state }));
vi.mock("@/lib/store-events.server", () => ({ recordStoreEvent: vi.fn() }));

beforeEach(async () => {
  vi.clearAllMocks(); state.calls = []; state.itemError = false;
  state.quote = await hashCommerceQuote(calculateCommerceQuote({
    lines: [{ variant_id: "v1", product_id: "p1", product_kind: "physical", preorder: true, currency: "MYR", quantity: 3, unit_price_cents: 7900 }],
    product_rules: [{ id: "volume", product_ids: ["p1"], min_quantity: 3, percent: 10 }],
    membership: { tier: "pro", welcome_eligible: false }, tax_cents: 0,
    shipping: { region: "MY", currency: "MYR", rate_cents: 1000, free_above_cents: 25000 },
  }));
  state.resolve.mockResolvedValue(state.quote); state.persist.mockResolvedValue(undefined); state.rpc.mockResolvedValue({ error: null });
  state.from.mockImplementation((table: string) => {
    let action = "read";
    const query: any = { then: (resolve: any) => Promise.resolve(result()).then(resolve) };
    const result = () => table === "product_variants" ? { data: [{ id: "v1", products: { title: "Jersey" } }], error: null }
      : table === "order_items" ? { error: state.itemError ? { message: "write failed" } : null }
      : { data: { id: "order-1", commerce_quote: state.quote, total_cents: 21263, guest_token: "guest-token" }, error: null };
    for (const name of ["select", "eq", "in"]) query[name] = () => query;
    query.single = async () => result();
    for (const name of ["insert", "update"]) query[name] = (payload: unknown) => { action = name; state.calls.push({ table, action, payload }); return query; };
    return query;
  });
});
function input() { return { expected_quote_hash: state.quote.quote_hash, items: [{ variant_id: "v1", quantity: 3 }], shipping_name: "QA", shipping_phone: "0123456789", shipping_address: "Test address", shipping_city: "KL", shipping_postcode: "50000" }; }
// C2-05 stamps payment_mode from the owner's settings row, so the order writer's only RPC is that mode read.
// The credentials RPC must never run on order creation.
function rpcNames() { return state.rpc.mock.calls.map((call) => call[0]); }
function insertedOrder() { return state.calls.find((call) => call.table === "orders" && call.action === "insert"); }

it.each(["member", "guest"])("writes the exact quote for %s with no independent discount arithmetic", async (kind) => {
  const saved = await createQuotedOrder(input(), kind === "member" ? "user-1" : null, kind === "guest" ? "qa@example.test" : undefined);
  expect(saved.total_cents).toBe(21263);
  expect(state.persist).toHaveBeenCalledWith(state, "order-1", state.quote);
  expect(rpcNames()).toEqual(["hitpay_runtime_mode"]);
  expect(state.calls.find((call) => call.table === "order_items").payload[0]).toMatchObject({ quantity: 3, unit_price_cents: 7900 });
  expect(state.calls[0].payload.user_id).toBe(kind === "member" ? "user-1" : null);
});
it("refuses changed prices before writing an order", async () => {
  await expect(createQuotedOrder({ ...input(), expected_quote_hash: "0".repeat(64) }, "user-1")).rejects.toThrow("price changed");
  expect(state.from).not.toHaveBeenCalled();
});
it("records a membership pricing refusal at the real order boundary", async () => {
  state.resolve.mockRejectedValue(
    Object.assign(new Error("QUOTE_MEMBERSHIP_UNAVAILABLE"), {
      code: "QUOTE_MEMBERSHIP_UNAVAILABLE",
      reason: "database offline",
    }),
  );

  await expect(createQuotedOrder(input(), "user-1")).rejects.toThrow("QUOTE_MEMBERSHIP_UNAVAILABLE");

  expect(state.calls.find((call) => call.table === "store_audit_log")).toMatchObject({
    action: "insert",
    payload: {
      actor: "user-1",
      action: "order_pricing_refused",
      entity: "order",
      entity_id: null,
      after: expect.objectContaining({
        user_id: "user-1",
        reason: "database offline",
        source: "createQuotedOrder",
      }),
    },
  });
  expect(state.calls.some((call) => call.table === "orders")).toBe(false);
});
it("fails the draft and stops before payment when item persistence fails", async () => {
  state.itemError = true;
  await expect(createQuotedOrder(input(), "user-1")).rejects.toThrow("could not be saved");
  expect(rpcNames()).toEqual(["hitpay_runtime_mode"]); expect(state.persist).not.toHaveBeenCalled();
  expect(state.calls.at(-1)).toMatchObject({ table: "orders", action: "update", payload: { status: "failed" } });
});
it("fails the draft when the atomic reservation rejects stock", async () => {
  state.persist.mockRejectedValue(new Error("An item just sold out. Review your cart and try again."));
  await expect(createQuotedOrder(input(), "user-1")).rejects.toThrow("sold out");
  expect(state.persist).toHaveBeenCalledOnce(); expect(state.calls.at(-1).payload.status).toBe("failed");
});
it("does not swallow snapshot persistence failure", async () => {
  state.persist.mockRejectedValue(new Error("QUOTE_PERSISTENCE_FAILED"));
  await expect(createQuotedOrder(input(), "user-1")).rejects.toThrow("QUOTE_PERSISTENCE_FAILED");
  expect(state.calls.at(-1).payload.status).toBe("failed");
});
it("stamps the order with the owner's settings mode, not the environment default", async () => {
  state.rpc.mockResolvedValueOnce({ data: "live", error: null });
  await createQuotedOrder(input(), "user-1");
  expect(insertedOrder().payload.payment_mode).toBe("live");
});
it("falls back to HITPAY_MODE only while the settings function is not deployed", async () => {
  vi.stubEnv("HITPAY_MODE", "live");
  try {
    state.rpc.mockResolvedValueOnce({ data: null, error: { message: "function hitpay_runtime_mode() does not exist", code: "42883" } });
    await createQuotedOrder(input(), "user-1");
    expect(insertedOrder().payload.payment_mode).toBe("live");
  } finally {
    vi.unstubAllEnvs();
  }
});
it("refuses to create any order row when the settings mode cannot be read", async () => {
  state.rpc.mockResolvedValueOnce({ data: null, error: { message: "connection reset", code: "08006" } });
  await expect(createQuotedOrder(input(), "user-1")).rejects.toThrow("checkout stopped before any payment was created");
  expect(state.calls.some((call) => call.table === "orders" || call.table === "order_items")).toBe(false);
  expect(state.persist).not.toHaveBeenCalled();
});
