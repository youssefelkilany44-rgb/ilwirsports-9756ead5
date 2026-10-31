import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateCommerceQuote, hashCommerceQuote } from "@/lib/commerce-quote";

const ORDER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const GUEST = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const OWNER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const h = vi.hoisted(() => ({ order: {} as any, auth: null as string | null, rpc: vi.fn(), notify: vi.fn(), rail: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (data: any) => data;
    const builder: any = { middleware: () => builder, inputValidator: (fn: typeof validate) => { validate = fn; return builder; },
      handler: (fn: any) => (args: any) => fn({ ...args, data: validate(args.data) }) };
    return builder;
  },
  createMiddleware: () => ({ server: () => ({}) }),
}));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => ({ headers: { get: () => h.auth ? "Bearer test-token" : "" } }) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { getClaims: async () => ({ data: { claims: { sub: h.auth } } }) } }) }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from(table: string) {
      const result = () => ({ data: table === "orders" ? h.order : table === "public_payment_methods" ? { whatsapp_number: "+60123456789" } : null, error: null });
      const q: any = { select: () => q, eq: () => q, maybeSingle: async () => result() };
      return q;
    },
    rpc: h.rpc,
  },
}));
vi.mock("@/lib/payment-rails.server", () => ({ assertOrderRailAllowed: h.rail }));
vi.mock("@/lib/notify-admins.server", () => ({ notifyAdmins: h.notify }));
import { submitWhatsAppOrderClaim } from "@/lib/orders.functions";

const invoke = async (data: Record<string, unknown>) => (submitWhatsAppOrderClaim as any)({ data });
beforeEach(async () => {
  vi.stubEnv("SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "unit-test-public-key");
  h.auth = null; h.rpc.mockReset().mockResolvedValue({ data: { payment_id: "payment-id", created: true }, error: null });
  h.notify.mockReset().mockResolvedValue(undefined); h.rail.mockReset().mockResolvedValue({ domain: "store" });
  const quote = await hashCommerceQuote(calculateCommerceQuote({
    lines: [{ variant_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", product_id: "11111111-1111-4111-8111-111111111111",
      product_kind: "power_up", quantity: 1, unit_price_cents: 3000, currency: "MYR", preorder: false }],
    membership: { tier: "free", welcome_eligible: false }, product_rules: [], shipping: null, tax_cents: 0,
  }));
  h.order = { id: ORDER, user_id: null, guest_token: GUEST, guest_expires_at: "2099-01-01T00:00:00Z",
    reservation_expires_at: "2099-01-01T00:00:00Z", reservation_released: false, status: "pending", total_cents: 3000,
    currency: "MYR", commerce_quote: quote };
});
afterEach(() => vi.unstubAllEnvs());

describe("WhatsApp order claim server entry point", () => {
  it("validates a real quote and returns the documented claim plus contact for a guest", async () => {
    expect(await invoke({ order_id: ORDER, guest_token: GUEST })).toEqual({ ok: true, payment_id: "payment-id", whatsapp_number: "+60123456789", created: true });
    expect(h.rail).toHaveBeenCalledWith(ORDER, "whatsapp");
    expect(h.rpc).toHaveBeenCalledWith("claim_whatsapp_order", { _order_id: ORDER, _caller_user_id: null,
      _guest_token: GUEST, _verified_quote_hash: h.order.commerce_quote.quote_hash });
  });

  it("accepts the authenticated owner and rejects a different owner or expired guest", async () => {
    h.order.user_id = OWNER; h.auth = OWNER;
    await expect(invoke({ order_id: ORDER })).resolves.toMatchObject({ ok: true });
    h.auth = "11111111-1111-4111-8111-111111111111";
    await expect(invoke({ order_id: ORDER })).rejects.toThrow(/forbidden/i);
    h.auth = null; h.order.user_id = null; h.order.guest_expires_at = "2001-01-01T00:00:00Z";
    await expect(invoke({ order_id: ORDER, guest_token: GUEST })).rejects.toThrow(/forbidden/i);
    expect(h.rpc).toHaveBeenCalledTimes(1);
  });

  it("stops before the claim RPC for a closed order or tampered quote", async () => {
    h.order.status = "cancelled";
    await expect(invoke({ order_id: ORDER, guest_token: GUEST })).rejects.toThrow(/not_payable/i);
    h.order.status = "pending"; h.order.commerce_quote.grand_total_cents = 1;
    await expect(invoke({ order_id: ORDER, guest_token: GUEST })).rejects.toThrow(/could not be verified/i);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("does not report success or notify when the claim transaction fails", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: "transaction failed" } });
    await expect(invoke({ order_id: ORDER, guest_token: GUEST })).rejects.toThrow(/whatsapp_claim_failed/i);
    expect(h.notify).not.toHaveBeenCalled();
  });
});
