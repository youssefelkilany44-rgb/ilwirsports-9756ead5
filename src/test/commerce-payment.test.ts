import { beforeEach, describe, expect, it, vi } from "vitest";
import { calculateCommerceQuote, hashCommerceQuote } from "@/lib/commerce-quote";
import { requirePayableQuote, startQuotedStorePayment } from "@/lib/commerce-payment.server";

const fake = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), fetch: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: fake }));
vi.mock("@/lib/hitpay-mode", () => ({
  resolveHitpayMode: () => "sandbox", assertHitpayReady: () => ({ apiKey: "test-only-not-a-key" }),
  hitpayPaymentRequestsUrl: () => "https://api.sandbox.hit-pay.com/v1/payment-requests",
}));
// C2-05: the kernel resolves mode and key through the runtime resolver (Vault, then env). The fixture keeps the
// same sandbox pair the old mock returned, so every assertion below is unchanged.
vi.mock("@/lib/hitpay-runtime.server", () => ({
  resolveHitpayRuntime: async () => ({
    mode: "sandbox", apiKey: "test-only-not-a-key", salt: "test-only-salt",
    modeSource: "settings", credentialSource: "env",
  }),
}));

async function order() {
  const quote = await hashCommerceQuote(calculateCommerceQuote({
    lines: [{ variant_id: "jersey", product_id: "jersey", product_kind: "physical", preorder: true, currency: "MYR", quantity: 3, unit_price_cents: 7900 }],
    product_rules: [{ id: "volume", product_ids: ["jersey"], min_quantity: 3, percent: 10 }],
    membership: { tier: "pro", welcome_eligible: false }, tax_cents: 0,
    shipping: { region: "MY", currency: "MYR", rate_cents: 1000, free_above_cents: 25000 },
  }));
  return { id: "order-1", status: "pending", reservation_expires_at: new Date(Date.now() + 60000).toISOString(),
    reservation_released: false, total_cents: quote.grand_total_cents, currency: quote.currency, commerce_quote: quote };
}

beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal("fetch", fake.fetch); });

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
    fake.rpc.mockResolvedValue({ data: { claimed: false, state: "ready", payment_id: "ledger-1", provider_ref: "pay-1", url: "https://sandbox.hit-pay.com/pay/1" }, error: null });
    const query: any = { select: () => query, eq: () => query, single: async () => ({ data: saved, error: null }) };
    fake.from.mockReturnValue(query);
    const result = await startQuotedStorePayment(saved, "qa@example.test", "https://example.test/done");
    expect(result.id).toBe("pay-1"); expect(fake.fetch).not.toHaveBeenCalled();
  });
  it("rejects a ready attempt without a ledger or when the order expired during retry", async () => {
    const saved = await order();
    const data = { claimed: false, state: "ready", provider_ref: "pay-1", url: "https://sandbox.hit-pay.com/pay/1" };
    fake.rpc.mockResolvedValueOnce({ data, error: null });
    await expect(startQuotedStorePayment(saved, "qa@example.test", "https://example.test/done")).rejects.toThrow("reconciliation");
    fake.rpc.mockResolvedValueOnce({ data: { ...data, payment_id: "ledger-1" }, error: null });
    const query: any = { select: () => query, eq: () => query, single: async () => ({ data: { ...saved, status: "abandoned" }, error: null }) };
    fake.from.mockReturnValue(query);
    await expect(startQuotedStorePayment(saved, "qa@example.test", "https://example.test/done")).rejects.toThrow("no longer be paid");
    expect(fake.fetch).not.toHaveBeenCalled();
  });
  it("blocks an in-flight or uncertain attempt without retrying the provider", async () => {
    fake.rpc.mockResolvedValue({ data: { claimed: false, state: "creating" }, error: null });
    await expect(startQuotedStorePayment(await order(), "qa@example.test", "https://example.test/done")).rejects.toThrow("reconciliation");
    expect(fake.fetch).not.toHaveBeenCalled();
  });
  it("sends the saved cents and refuses to expose a URL when ledger completion fails", async () => {
    fake.rpc.mockResolvedValueOnce({ data: { claimed: true, attempt_token: "attempt-1" }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "ledger down" } });
    fake.fetch.mockResolvedValue(new Response(JSON.stringify({ id: "pay-1", url: "https://sandbox.hit-pay.com/pay/1" }), { status: 200 }));
    await expect(startQuotedStorePayment(await order(), "qa@example.test", "https://example.test/done")).rejects.toThrow("reconciliation");
    const payload = fake.fetch.mock.calls[0][1].body as URLSearchParams;
    expect(payload.get("amount")).toBe("212.63"); expect(payload.get("currency")).toBe("MYR");
    expect(fake.fetch).toHaveBeenCalledTimes(1);
  });
  it("MONEY-02: the HitPay page expires with the stock reservation (SGT expiry_date)", async () => {
    const saved = { ...await order(), reservation_expires_at: "2099-01-01T10:15:30.900Z" };
    fake.rpc.mockResolvedValueOnce({ data: { claimed: true, attempt_token: "attempt-1" }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "ledger down" } });
    fake.fetch.mockResolvedValue(new Response(JSON.stringify({ id: "pay-1", url: "https://sandbox.hit-pay.com/pay/1" }), { status: 200 }));
    await expect(startQuotedStorePayment(saved, "qa@example.test", "https://example.test/done")).rejects.toThrow();
    const payload = fake.fetch.mock.calls[0][1].body as URLSearchParams;
    // 10:15:30Z -> 18:15:30 SGT, truncated (never later than the reservation).
    expect(payload.get("expiry_date")).toBe("2099-01-01 18:15:30");
  });
  it("only returns the URL after ledger completion and a fresh payable-order read", async () => {
    const saved = await order();
    fake.rpc.mockResolvedValueOnce({ data: { claimed: true, attempt_token: "attempt-1" }, error: null })
      .mockResolvedValueOnce({ data: "ledger-1", error: null });
    fake.fetch.mockResolvedValue(new Response(JSON.stringify({ id: "pay-1", url: "https://sandbox.hit-pay.com/pay/1" }), { status: 200 }));
    const query: any = { select: () => query, eq: () => query, single: async () => ({ data: saved, error: null }) };
    fake.from.mockReturnValue(query);
    expect((await startQuotedStorePayment(saved, "qa@example.test", "https://example.test/done")).id).toBe("pay-1");
    expect(fake.rpc.mock.calls[1][0]).toBe("complete_store_payment_attempt");
  });
});
