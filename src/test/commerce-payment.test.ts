import { beforeEach, describe, expect, it, vi } from "vitest";
import { calculateCommerceQuote, hashCommerceQuote } from "@/lib/commerce-quote";
import { requirePayableQuote, startQuotedStorePayment } from "@/lib/commerce-payment.server";

const PRODUCT = "11111111-1111-4111-8111-111111111111";
const VARIANT = "22222222-2222-4222-8222-222222222222";
const fake = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), fetch: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: fake }));
vi.mock("@/lib/hitpay-mode", () => ({
  resolveHitpayMode: () => "sandbox", assertHitpayReady: () => ({ apiKey: "test-only-not-a-key" }),
  hitpayPaymentRequestsUrl: () => "https://api.sandbox.hit-pay.com/v1/payment-requests",
}));
// C2-05: the kernel resolves mode and key through the runtime resolver (Vault, then env). The fixture keeps the
// same sandbox pair the old mock returned, so every assertion below is unchanged.
vi.mock("@/lib/hitpay-runtime.server", async (original) => ({
  ...await original<typeof import("@/lib/hitpay-runtime.server")>(),
  resolvePaymentRailSettings: async () => ({
    hitpayEnabled: true, whatsappEnabled: false, duitnowEnabled: false,
    hitpayConfigured: true, whatsappConfigured: false, duitnowConfigured: false,
    hitpayReady: true, whatsappReady: false, duitnowReady: false,
    domainRules: { store: { hitpay: true, whatsapp: false, duitnow: false } },
  }),
  resolveHitpayRuntime: async () => ({
    mode: "sandbox", apiKey: "test-only-not-a-key", salt: "test-only-salt",
    modeSource: "settings", credentialSource: "env",
  }),
}));

async function order() {
  const quote = await hashCommerceQuote(calculateCommerceQuote({
    lines: [{ variant_id: VARIANT, product_id: PRODUCT, product_kind: "physical", preorder: true, currency: "MYR", quantity: 3, unit_price_cents: 7900 }],
    product_rules: [{ id: "volume", product_ids: [PRODUCT], min_quantity: 3, percent: 10 }],
    membership: { tier: "pro", welcome_eligible: false }, tax_cents: 0,
    shipping: { region: "MY", currency: "MYR", rate_cents: 1000, free_above_cents: 25000 },
  }));
  return { id: "order-1", payment_mode: "sandbox", status: "pending", reservation_expires_at: new Date(Date.now() + 60000).toISOString(),
    reservation_released: false, total_cents: quote.grand_total_cents, currency: quote.currency, commerce_quote: quote };
}

function begin(saved: Awaited<ReturnType<typeof order>>, fields: Record<string, unknown>) {
  return { claimed: false, state: "creating", order_id: saved.id, mode: "sandbox", quote_hash: saved.commerce_quote.quote_hash, attempt_token: "33333333-3333-4333-8333-333333333333", payment_id: null, provider_ref: null, url: null, ...fields };
}

// Exercise the real order rail resolver, not a permissive mock of the guard.
function setOrderRows(saved: Awaited<ReturnType<typeof order>>, rechecked = saved, hitpay = true, tampered = false) {
  const rows: Record<string, unknown> = {
    orders: saved,
    order_entitlements: null,
    order_items: saved.commerce_quote.lines.map(line => ({
      variant_id: line.variant_id, line_key: line.line_key, quantity: line.quantity,
      unit_price_cents: line.unit_price_cents + (tampered ? 1 : 0),
    })),
    product_variants: [{ id: VARIANT, product_id: PRODUCT, price_cents: 7900 }],
    products: [{ id: PRODUCT, title: "QA item", price_cents: 7900, product_kind: "physical",
      preorder: true, payment_rails: { hitpay, whatsapp: false, duitnow: false } }],
  };
  fake.from.mockImplementation((table: string) => {
    if (!Object.hasOwn(rows, table)) throw new Error("Unexpected fixture table: " + table);
    const result = () => ({ data: rows[table], error: null });
    const q = {
      select: () => q, eq: () => q, in: async () => result(),
      maybeSingle: async () => result(),
      single: async () => ({ data: table === "orders" ? rechecked : rows[table], error: null }),
      then: (resolve: (value: ReturnType<typeof result>) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(result()).then(resolve, reject),
    };
    return q;
  });
}

beforeEach(async () => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", fake.fetch);
  setOrderRows(await order());
});

describe("Store payment boundary", () => {
  it("accepts a genuine immutable snapshot", async () => {
    expect((await requirePayableQuote(await order())).grand_total_cents).toBe(21263);
  });
  it.each(["paid", "packed", "shipped", "delivered", "failed", "abandoned", "cancelled", "refunded"])("refuses %s before any external call", async (status) => {
    await expect(startQuotedStorePayment({ ...await order(), status }, "qa@example.test", "https://example.test/done")).rejects.toThrow("no longer be paid");
    expect(fake.rpc).not.toHaveBeenCalled(); expect(fake.fetch).not.toHaveBeenCalled();
  });
  it("rejects expiry, missing snapshot, row tampering and snapshot tampering", async () => {
    const o = await order();
    await expect(requirePayableQuote({ ...o, reservation_expires_at: new Date(0).toISOString() })).rejects.toThrow();
    await expect(requirePayableQuote({ ...o, commerce_quote: null })).rejects.toThrow();
    await expect(requirePayableQuote({ ...o, total_cents: 23700 })).rejects.toThrow();
    await expect(requirePayableQuote({ ...o, commerce_quote: { ...o.commerce_quote, tax_cents: 10 } })).rejects.toThrow();
  });
  it("reuses a ready attempt and never issues a second POST", async () => {
    const saved = await order();
    fake.rpc.mockResolvedValue({ data: begin(saved, { claimed: false, state: "ready", payment_id: "ledger-1", provider_ref: "pay-1", url: "https://sandbox.hit-pay.com/pay/1" }), error: null });
    setOrderRows(saved);
    const result = await startQuotedStorePayment(saved, "qa@example.test", "https://example.test/done");
    expect(result.id).toBe("pay-1"); expect(fake.fetch).not.toHaveBeenCalled();
  });
  it("rejects a ready attempt without a ledger or when the order expired during retry", async () => {
    const saved = await order();
    const data = begin(saved, { claimed: false, state: "ready", provider_ref: "pay-1", url: "https://sandbox.hit-pay.com/pay/1" });
    fake.rpc.mockResolvedValueOnce({ data, error: null });
    await expect(startQuotedStorePayment(saved, "qa@example.test", "https://example.test/done")).rejects.toThrow("reconciliation");
    fake.rpc.mockResolvedValueOnce({ data: { ...data, payment_id: "ledger-1" }, error: null });
    setOrderRows(saved, { ...saved, status: "abandoned" });
    await expect(startQuotedStorePayment(saved, "qa@example.test", "https://example.test/done")).rejects.toThrow("no longer be paid");
    expect(fake.fetch).not.toHaveBeenCalled();
  });
  it("blocks an in-flight or uncertain attempt without retrying the provider", async () => {
    const saved = await order(); setOrderRows(saved);
    fake.rpc.mockResolvedValue({ data: begin(saved, {}), error: null });
    await expect(startQuotedStorePayment(saved, "qa@example.test", "https://example.test/done")).rejects.toThrow("reconciliation");
    expect(fake.fetch).not.toHaveBeenCalled();
  });
  it("sends the saved cents and refuses to expose a URL when ledger completion fails", async () => {
    const saved = await order(); setOrderRows(saved);
    fake.rpc.mockResolvedValueOnce({ data: begin(saved, { claimed: true }), error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "ledger down" } });
    fake.fetch.mockResolvedValue(new Response(JSON.stringify({ id: "pay-1", url: "https://sandbox.hit-pay.com/pay/1" }), { status: 200 }));
    await expect(startQuotedStorePayment(saved, "qa@example.test", "https://example.test/done")).rejects.toThrow("reconciliation");
    const payload = fake.fetch.mock.calls[0][1].body as URLSearchParams;
    expect(payload.get("amount")).toBe("212.63"); expect(payload.get("currency")).toBe("MYR");
    expect(fake.fetch).toHaveBeenCalledTimes(1);
  });
  it("labels the HitPay request with a human-readable purpose (order number + product names)", async () => {
    const saved = await order(); setOrderRows(saved);
    fake.rpc.mockResolvedValueOnce({ data: begin(saved, { claimed: true }), error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "ledger down" } });
    fake.fetch.mockResolvedValue(new Response(JSON.stringify({ id: "pay-1", url: "https://sandbox.hit-pay.com/pay/1" }), { status: 200 }));
    await expect(startQuotedStorePayment(saved, "qa@example.test", "https://example.test/done")).rejects.toThrow("reconciliation");
    const payload = fake.fetch.mock.calls[0][1].body as URLSearchParams;
    expect(payload.get("purpose")).toBe("ILWIR order #ORDER-1, QA item");
    expect(payload.get("reference_number")).toBe("order-1");
  });
  it("falls back to the bare order number in purpose when product names are unavailable", async () => {
    const saved = await order(); setOrderRows(saved);
    const baseFrom = fake.from.getMockImplementation()!;
    fake.from.mockImplementation((table: string) => {
      const inner = baseFrom(table) as any;
      if (table !== "products") return inner;
      // Only the purpose label lookup (select("id, title")) fails; the rail
      // resolver's own products read keeps working.
      return { ...inner, select: (cols?: string) => {
        const q = inner.select();
        if (cols === "id, title") return { ...q, in: async () => ({ data: null, error: { message: "catalog down" } }) };
        return q;
      } };
    });
    fake.rpc.mockResolvedValueOnce({ data: begin(saved, { claimed: true }), error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "ledger down" } });
    fake.fetch.mockResolvedValue(new Response(JSON.stringify({ id: "pay-1", url: "https://sandbox.hit-pay.com/pay/1" }), { status: 200 }));
    await expect(startQuotedStorePayment(saved, "qa@example.test", "https://example.test/done")).rejects.toThrow("reconciliation");
    const payload = fake.fetch.mock.calls[0][1].body as URLSearchParams;
    expect(payload.get("purpose")).toBe("ILWIR order #ORDER-1");
  });
  it("MONEY-02: the HitPay page expires with the stock reservation (SGT expiry_date)", async () => {
    const saved = { ...await order(), reservation_expires_at: "2099-01-01T10:15:30.900Z" };
    setOrderRows(saved);
    fake.rpc.mockResolvedValueOnce({ data: begin(saved, { claimed: true }), error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "ledger down" } });
    fake.fetch.mockResolvedValue(new Response(JSON.stringify({ id: "pay-1", url: "https://sandbox.hit-pay.com/pay/1" }), { status: 200 }));
    await expect(startQuotedStorePayment(saved, "qa@example.test", "https://example.test/done")).rejects.toThrow();
    const payload = fake.fetch.mock.calls[0][1].body as URLSearchParams;
    // 10:15:30Z -> 18:15:30 SGT, truncated (never later than the reservation).
    expect(payload.get("expiry_date")).toBe("2099-01-01 18:15:30");
  });
  it("refuses changed runtime mode before claiming an attempt", async () => {
    const saved = {...await order(),payment_mode:"live"};
    await expect(startQuotedStorePayment(saved,"qa@example.test","https://example.test/done")).rejects.toThrow();
    expect(fake.rpc).not.toHaveBeenCalled(); expect(fake.fetch).not.toHaveBeenCalled();
  });
  it("blocks a disabled product rail before claiming a payment attempt", async () => {
    const saved = await order();
    setOrderRows(saved, saved, false);
    await expect(startQuotedStorePayment(saved, "qa@example.test", "https://example.test/done")).rejects.toThrow("no_common_payment_rail");
    expect(fake.rpc).not.toHaveBeenCalled();
    expect(fake.fetch).not.toHaveBeenCalled();
  });
  it("blocks mismatched persisted order items before contacting the provider", async () => {
    const saved = await order();
    setOrderRows(saved, saved, true, true);
    await expect(startQuotedStorePayment(saved, "qa@example.test", "https://example.test/done")).rejects.toThrow("Order quote and items do not match");
    expect(fake.rpc).not.toHaveBeenCalled();
    expect(fake.fetch).not.toHaveBeenCalled();
  });
  it("only returns the URL after ledger completion and a fresh payable-order read", async () => {
    const saved = await order();
    fake.rpc.mockResolvedValueOnce({ data: begin(saved, { claimed: true }), error: null })
      .mockResolvedValueOnce({ data: "ledger-1", error: null });
    fake.fetch.mockResolvedValue(new Response(JSON.stringify({ id: "pay-1", url: "https://sandbox.hit-pay.com/pay/1" }), { status: 200 }));
    setOrderRows(saved);
    expect((await startQuotedStorePayment(saved, "qa@example.test", "https://example.test/done")).id).toBe("pay-1");
    expect(fake.rpc.mock.calls[1][0]).toBe("complete_store_payment_attempt");
  });
});
