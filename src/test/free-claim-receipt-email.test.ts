/**
 * Phase E Task 3 — a free claim must EMAIL the buyer.
 *
 * Live evidence (2026-10-12): the owner claimed the free "QA Free Dua Card"
 * PDF on ilwirsports.app. Order `a099bd6d` exists with `status = 'paid'`, the
 * entitlement landed in their library — and `email_send_log` has NO row for
 * that order. `free-claim.functions.ts` never called a mailer at all, so the
 * only confirmation a claimer ever got was a client-side navigation. Close the
 * tab and the purchase left no trace in their inbox.
 *
 * The claim is the money-free rail, so the receipt send must be strictly
 * best-effort: a mailer outage may never cost a shopper the thing they claimed
 * (the negative control below). It must also never trust a client-supplied
 * address for an AUTHENTICATED claimer — otherwise a signed-in claim becomes a
 * way to mail an ILWIR receipt, carrying the order reference, to any address an
 * attacker types.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  rpc: vi.fn(),
  getUserById: vi.fn(),
  getClaims: vi.fn(),
  authHeader: "",
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (value: any) => value;
    const chain: any = {
      middleware: () => chain,
      inputValidator: (fn: any) => {
        validate = fn;
        return chain;
      },
      handler: (fn: any) => (input: any) => fn({ ...input, data: validate(input?.data) }),
    };
    return chain;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => ({ headers: { get: () => mocks.authHeader } }),
}));
vi.mock("@/lib/rate-limit.server", () => ({ checkRateLimit: () => ({ ok: true }) }));
vi.mock("@/lib/email/send.server", () => ({ sendTransactionalEmailServer: mocks.sendEmail }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { getClaims: mocks.getClaims }, rpc: mocks.rpc }),
}));

/**
 * One table-aware fake for the whole receipt assembly. The real code issues
 * several differently-shaped reads against `orders` and `order_items`; keying
 * on the requested COLUMNS rather than on call order means the test does not
 * silently pass if those reads are reordered.
 */
const PRODUCT_KIND = { value: "digital_download" as string };
function fakeDb() {
  const answer = (table: string, columns: string) => {
    if (table === "products") {
      return { data: { product_kind: PRODUCT_KIND.value, billing_model: "one_time" }, error: null };
    }
    if (table === "orders") {
      if (columns.includes("commerce_quote")) return { data: { commerce_quote: null }, error: null };
      if (columns.includes("subtotal_cents")) {
        return { data: { subtotal_cents: 0, shipping_cents: 0, total_cents: 0 }, error: null };
      }
      return {
        data: {
          total_cents: 0,
          currency: "MYR",
          shipping_name: "Yusuf",
          guest_token: "tok-1",
          guest_expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        },
        error: null,
      };
    }
    if (table === "order_items") {
      if (columns.includes("variant:variant_id")) {
        return {
          data: [{ variant_id: "v1", variant: { products: { product_kind: PRODUCT_KIND.value } } }],
          error: null,
        };
      }
      return {
        data: [{ quantity: 1, product_title: "QA Free Dua Card", variant_label: null }],
        error: null,
      };
    }
    return { data: null, error: null };
  };
  return {
    from: (table: string) => {
      let columns = "";
      const builder: any = {
        select: (c: string) => {
          columns = c ?? "";
          return builder;
        },
        eq: () => builder,
        in: () => builder,
        is: () => builder,
        update: () => builder,
        insert: async () => ({ error: null }),
        order: () => builder,
        limit: () => builder,
        maybeSingle: async () => answer(table, columns),
        then: (resolve: any) => Promise.resolve(answer(table, columns)).then(resolve),
      };
      return builder;
    },
    rpc: mocks.rpc,
    auth: { admin: { getUserById: mocks.getUserById } },
  };
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: fakeDb() }));

import { claimFreeProduct } from "@/lib/store/free-claim.functions";

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const VARIANT_ID = "22222222-2222-4222-8222-222222222222";
const ORDER_ID = "a099bd6d-0000-4000-8000-000000000000";
const USER_ID = "33333333-3333-4333-8333-333333333333";

function claim(data: Record<string, unknown>) {
  return (claimFreeProduct as any)({ data });
}

beforeEach(() => {
  PRODUCT_KIND.value = "digital_download";
  mocks.authHeader = "";
  mocks.sendEmail.mockReset().mockResolvedValue({ sent: true });
  mocks.getClaims.mockReset().mockResolvedValue({ data: { claims: { sub: USER_ID } } });
  mocks.getUserById
    .mockReset()
    .mockResolvedValue({ data: { user: { email: "owner@ilwirsports.app" } }, error: null });
  mocks.rpc.mockReset().mockResolvedValue({
    data: { order_id: ORDER_ID, guest_token: "tok-1" },
    error: null,
  });
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_PUBLISHABLE_KEY = "pk_test";
});

describe("Phase E Task 3 — the free claim emails the claimer", () => {
  it("a GUEST claim sends exactly one order-receipt to the address they typed", async () => {
    const res = await claim({
      product_id: PRODUCT_ID,
      variant_id: VARIANT_ID,
      email: "guest@example.com",
    });
    expect(res.order_id).toBe(ORDER_ID);

    const receipts = mocks.sendEmail.mock.calls.filter(
      (c) => c[0]?.templateName === "order-receipt",
    );
    expect(receipts).toHaveLength(1);
    const sent = receipts[0][0];
    expect(sent.recipientEmail).toBe("guest@example.com");
    // The SAME key the guest paid path uses, so an order that later also runs
    // handleGuestOrderPaid cannot send two receipts for one order.
    expect(sent.idempotencyKey).toBe(`order-receipt:${ORDER_ID}`);
    expect(sent.templateData.needsShipping).toBe(false);
    expect(sent.templateData.hasDigitalItems).toBe(true);
    expect(sent.templateData.orderId).toBe(ORDER_ID);
  });

  it("a SIGNED-IN claim mails the account's own address, never the posted one", async () => {
    mocks.authHeader = "Bearer jwt-token";
    await claim({
      product_id: PRODUCT_ID,
      variant_id: VARIANT_ID,
      // A signed-in caller's input must not be able to redirect the receipt.
      email: "attacker@example.com",
    });
    const sent = mocks.sendEmail.mock.calls.find(
      (c) => c[0]?.templateName === "order-receipt",
    )?.[0];
    expect(sent).toBeDefined();
    expect(sent.recipientEmail).toBe("owner@ilwirsports.app");
    expect(JSON.stringify(sent)).not.toContain("attacker@example.com");
    // A member receipt must not carry the guest sign-in pitch.
    expect(sent.templateData.isGuest).toBe(false);
  });

  it("a free PHYSICAL claim is still told about shipping (negative control)", async () => {
    PRODUCT_KIND.value = "physical";
    await claim({
      product_id: PRODUCT_ID,
      variant_id: VARIANT_ID,
      email: "guest@example.com",
      shipping: {
        name: "Yusuf",
        address: "1 Jalan Satu",
        city: "Kuala Lumpur",
        postcode: "50000",
      },
    });
    const sent = mocks.sendEmail.mock.calls.find(
      (c) => c[0]?.templateName === "order-receipt",
    )?.[0];
    expect(sent.templateData.needsShipping).toBe(true);
    expect(sent.templateData.hasDigitalItems).toBe(false);
  });

  it("a mailer outage never costs the shopper the claim (negative control)", async () => {
    mocks.sendEmail.mockRejectedValue(new Error("resend 503"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await claim({
      product_id: PRODUCT_ID,
      variant_id: VARIANT_ID,
      email: "guest@example.com",
    });
    expect(res).toEqual({ order_id: ORDER_ID, guest_token: "tok-1" });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("the receipt is sent AFTER the claim succeeded, never for a failed one", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "OUT_OF_STOCK" } });
    await expect(
      claim({ product_id: PRODUCT_ID, variant_id: VARIANT_ID, email: "guest@example.com" }),
    ).rejects.toThrow();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });
});
