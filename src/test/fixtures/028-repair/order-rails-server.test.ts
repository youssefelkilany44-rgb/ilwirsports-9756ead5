import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateCommerceQuote, hashCommerceQuote } from "@/lib/commerce-quote";

const ORDER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const VARIANT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PRODUCT = "11111111-1111-4111-8111-111111111111";
const OWNER = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const GUEST = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const h = vi.hoisted(() => ({ auth: null as string | null, mode:"live" as "live"|"sandbox", rows: {} as Record<string, any>, errors: {} as Record<string, any> }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (data: any) => data;
    const builder: any = { middleware: () => builder, inputValidator: (fn: typeof validate) => { validate = fn; return builder; },
      handler: (fn: any) => (args: any) => fn({ ...args, data: validate(args.data) }) };
    return builder;
  },
  createMiddleware: () => ({ server: () => ({}) }),
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => ({ headers: { get: () => h.auth ? "Bearer unit-test-token" : "" } }),
  setResponseHeader: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { getClaims: async () => ({ data: { claims: { sub: h.auth } } }) } }) }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from(table: string) {
      const result = () => ({ data: h.rows[table] ?? null, error: h.errors[table] ?? null });
      const q: any = { select: () => q, eq: () => q, in: async () => result(), maybeSingle: async () => result(),
        single: async () => result(), then: (resolve: any, reject: any) => Promise.resolve(result()).then(resolve, reject) };
      return q;
    },
  },
}));
vi.mock("@/lib/hitpay-runtime.server", async (original) => ({
  ...await original<typeof import("@/lib/hitpay-runtime.server")>(),
  resolvePaymentRailSettings: async () => ({ mode:h.mode, hitpayEnabled:true,whatsappEnabled:true,duitnowEnabled:true,hitpayReady: true, whatsappReady: true, duitnowReady: true,
    hitpayConfigured:true,whatsappConfigured:true,duitnowConfigured:true,
    domainRules: { store: { hitpay: true, whatsapp: true, duitnow: true }, boosts:{hitpay:true,whatsapp:false,duitnow:false},memberships:{hitpay:true,whatsapp:false,duitnow:false},flex_league:{hitpay:false,whatsapp:false,duitnow:false},team_league:{hitpay:false,whatsapp:false,duitnow:false} } }),
}));

import { getOrderCheckoutRails } from "@/lib/payment-methods.functions";
const invoke = async (data: Record<string, unknown>) => (getOrderCheckoutRails as any)({ data });

beforeEach(async () => {
  vi.stubEnv("SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "unit-test-public-key");
  const quote = await hashCommerceQuote(calculateCommerceQuote({
    lines: [{ variant_id: VARIANT, product_id: PRODUCT, product_kind: "power_up", delivery_method: "account_unlock", quantity: 1,
      unit_price_cents: 500, currency: "MYR", preorder: false }],
    membership: { tier: "free", welcome_eligible: false }, product_rules: [], shipping: null, tax_cents: 0,
  }));
  h.auth = OWNER; h.mode="live"; h.errors = {};
  h.rows = {
    orders: { id: ORDER, user_id: OWNER, status: "pending", payment_mode:"live", total_cents: 500, currency: "MYR",
      reservation_expires_at: "2099-01-01T00:00:00Z", reservation_released: false,
      guest_token: GUEST, guest_expires_at: "2099-01-01T00:00:00Z", commerce_quote: quote },
    order_entitlements: null,
    order_items: [{ variant_id: VARIANT, quantity: 1, unit_price_cents: 500 }],
    product_variants: [{ id: VARIANT, product_id: PRODUCT, price_cents: 0 }],
    // The current catalog changed price after the order; the kind stays intact.
    products: [{ id: PRODUCT, title: "Item", price_cents: 0, product_kind: "power_up",
      payment_rails: { hitpay: true, whatsapp: true, duitnow: true } }],
  };
});
afterEach(() => vi.unstubAllEnvs());

describe("order-authoritative checkout rails", () => {
  it("fails closed when the recorded payment mode is unknown", async () => {
    delete h.rows.orders.payment_mode;
    expect(await invoke({order_id:ORDER})).toMatchObject({rails:[],free:false});
  });
  it("never exposes manual rails for a sandbox quote", async () => {
    h.rows.orders.payment_mode="sandbox"; h.mode="sandbox";
    expect(await invoke({order_id:ORDER})).toMatchObject({rails:["hitpay"],free:false});
  });
  it("keeps a quoted paid power-up HitPay-only even when the catalog is now free", async () => {
    const result = await invoke({ order_id: ORDER });
    expect(result).toMatchObject({ rails: ["hitpay"], free: false });
    expect(Object.keys(result).sort()).toEqual(["free", "limited_by", "rails", "selected_rails"]);
    expect(result.selected_rails).toEqual(["hitpay"]);
  });

  it("does not mistake a digital download's power_up inventory projection for an XP boost", async () => {
    h.rows.orders.commerce_quote = await hashCommerceQuote(calculateCommerceQuote({
      lines: [{ variant_id: VARIANT, product_id: PRODUCT, product_kind: "power_up", delivery_method: "download", quantity: 1,
        unit_price_cents: 500, currency: "MYR", preorder: false }],
      membership: { tier: "free", welcome_eligible: false }, product_rules: [], shipping: null, tax_cents: 0,
    }));
    h.rows.products[0].product_kind = "digital_download";
    expect(await invoke({ order_id: ORDER })).toMatchObject({ rails: ["hitpay", "whatsapp", "duitnow"], free: false });
  });

  it("keeps a quoted physical shipping line on its allowed rails if the catalog delivery override later changes", async () => {
    h.rows.orders.commerce_quote = await hashCommerceQuote(calculateCommerceQuote({
      lines: [{ variant_id: VARIANT, product_id: PRODUCT, product_kind: "physical", delivery_method: "shipping", quantity: 1,
        unit_price_cents: 500, currency: "MYR", preorder: false }],
      membership: { tier: "free", welcome_eligible: false }, product_rules: [],
      shipping: { region: "MY", rate_cents: 0, free_above_cents: null, currency: "MYR" }, tax_cents: 0,
    }));
    h.rows.products[0].product_kind = "physical";
    h.rows.products[0].delivery_method = "account_unlock";
    expect(await invoke({ order_id: ORDER })).toMatchObject({ rails: ["hitpay", "whatsapp", "duitnow"], free: false });
    // Product rail switches remain live authority even though delivery is frozen.
    h.rows.products[0].payment_rails = { hitpay: true, whatsapp: false, duitnow: true };
    expect(await invoke({ order_id: ORDER })).toMatchObject({ rails: ["hitpay", "duitnow"], free: false });
  });

  it("rejects a different owner and an expired guest capability", async () => {
    h.auth = OTHER;
    await expect(invoke({ order_id: ORDER })).rejects.toThrow(/forbidden|unauthor|order_unavailable/i);
    // A stale guest token on an owned order is never an alternate credential.
    await expect(invoke({ order_id: ORDER, guest_token: GUEST })).rejects.toThrow(/forbidden|unauthor|order_unavailable/i);
    h.auth = null;
    await expect(invoke({ order_id: ORDER, guest_token: GUEST })).rejects.toThrow(/forbidden|unauthor|order_unavailable/i);
    h.auth = null; h.rows.orders.user_id = null;
    await expect(invoke({ order_id: ORDER, guest_token: GUEST })).resolves.toMatchObject({ rails: ["hitpay"] });
    h.rows.orders.guest_expires_at = "2001-01-01T00:00:00Z";
    await expect(invoke({ order_id: ORDER, guest_token: GUEST })).rejects.toThrow(/forbidden|unauthor|order_unavailable/i);
    h.rows.orders.guest_expires_at = null;
    await expect(invoke({ order_id: ORDER, guest_token: GUEST })).rejects.toThrow(/forbidden|unauthor|order_unavailable/i);
  });

  it("refuses tampered quote contents and missing order items rather than advertising a rail", async () => {
    h.rows.orders.commerce_quote.lines[0].unit_price_cents = 1;
    await expect(invoke({ order_id: ORDER })).rejects.toThrow();
    h.rows.orders.commerce_quote.lines[0].unit_price_cents = 500;
    h.rows.order_items = [];
    await expect(invoke({ order_id: ORDER })).rejects.toThrow();
  });
});

it.each([["sandbox","live"],["live","sandbox"]] as const)("returns a verified hold for %s order when global mode is %s",async(recorded,active)=>{
 h.rows.orders.payment_mode=recorded;h.mode=active;
 expect(await invoke({order_id:ORDER})).toMatchObject({rails:[],selected_rails:["hitpay"],free:false,hold_reason:"mode_changed"});
});

it.each([["sandbox","live"],["live","sandbox"]] as const)("keeps all selected merchandise controls in %s -> %s while fencing every payment and applying product toggles",async(recorded,active)=>{
 h.rows.orders.commerce_quote=await hashCommerceQuote(calculateCommerceQuote({
  lines:[{variant_id:VARIANT,product_id:PRODUCT,product_kind:"power_up",delivery_method:"download",quantity:1,unit_price_cents:500,currency:"MYR",preorder:false}],
  membership:{tier:"free",welcome_eligible:false},product_rules:[],shipping:null,tax_cents:0,
 }));
 h.rows.products[0].product_kind="digital_download";
 h.rows.orders.payment_mode=recorded;h.mode=active;
 expect(await invoke({order_id:ORDER})).toMatchObject({rails:[],selected_rails:["hitpay","whatsapp","duitnow"],hold_reason:"mode_changed"});
 h.rows.products[0].payment_rails.whatsapp=false;
 expect(await invoke({order_id:ORDER})).toMatchObject({rails:[],selected_rails:["hitpay","duitnow"],hold_reason:"mode_changed"});
 h.mode=recorded;
 expect(await invoke({order_id:ORDER})).toMatchObject({rails:["hitpay","duitnow"],selected_rails:["hitpay","duitnow"]});
});
