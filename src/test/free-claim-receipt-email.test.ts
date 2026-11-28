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
  continueAfterResponse: vi.fn(),
  readReward: vi.fn(),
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
vi.mock("@/lib/worker-request-context.server", () => ({
  continueAfterResponse: mocks.continueAfterResponse,
}));
vi.mock("@/lib/email/send.server", () => ({ sendTransactionalEmailServer: mocks.sendEmail }));
vi.mock("@/lib/store/free-reward-receipt.server",()=>({readMyFreeRewardReceipt:mocks.readReward}));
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
/**
 * Fix round 1 (M2): who the ORDER belongs to, as the orders row records it. A
 * replayed idempotency key returns an EXISTING order, so the receipt must go to
 * the order's own address and only when the caller is that order's owner.
 */
const ORDER_OWNER = {
  user_id: null as string | null,
  guest_email: "guest@example.com" as string | null,
};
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
          payment_mode: "free",
          status: "paid",
          currency: "MYR",
          shipping_name: "Yusuf",
          guest_token: "tok-1",
          user_id: ORDER_OWNER.user_id,
          guest_email: ORDER_OWNER.guest_email,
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
  ORDER_OWNER.user_id = null;
  ORDER_OWNER.guest_email = "guest@example.com";
  mocks.authHeader = "";
  mocks.sendEmail.mockReset().mockResolvedValue({ sent: true });
  mocks.readReward.mockReset().mockResolvedValue({state:"unavailable",cart_eligibility:"not_evaluated"});
  mocks.continueAfterResponse.mockReset().mockReturnValue("registered");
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
    ORDER_OWNER.user_id = USER_ID;
    ORDER_OWNER.guest_email = null;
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

  it("sends only the original committed account reward with a verified free claim",async()=>{
    const grantId="55555555-5555-4555-8555-555555555555";
    const code="IFR-"+grantId.replace(/-/g,"").toUpperCase();
    mocks.authHeader="Bearer jwt-token";ORDER_OWNER.user_id=USER_ID;ORDER_OWNER.guest_email=null;
    mocks.readReward.mockResolvedValue({
      state:"grant",status:"available",grant_id:grantId,source_claim_id:VARIANT_ID,source_order_id:ORDER_ID,source_product_id:PRODUCT_ID,
      issued_at:"2026-11-29T00:00:00Z",expires_at:"2026-12-29T00:00:00Z",percent:5,code,currency:"MYR",
      policy_revision:USER_ID,claim_order_id:ORDER_ID,claim_relation:"source_claim",cart_eligibility:"not_evaluated",
    });
    await claim({product_id:PRODUCT_ID,variant_id:VARIANT_ID,email:"attacker@example.com"});
    expect(mocks.readReward).toHaveBeenCalledExactlyOnceWith(expect.any(Object),{claim_order_id:ORDER_ID});
    expect(mocks.sendEmail.mock.calls[0][0]).toMatchObject({recipientEmail:"owner@ilwirsports.app",idempotencyKey:"order-receipt:"+ORDER_ID,templateData:{freeClaim:true,freeClaimReward:{percent:5,code,expires_at:"2026-12-29T00:00:00Z"}}});
  });
  it("still sends the free receipt if reward verification is unavailable and never issues a guest code",async()=>{
    mocks.authHeader="Bearer jwt-token";ORDER_OWNER.user_id=USER_ID;ORDER_OWNER.guest_email=null;
    mocks.readReward.mockRejectedValueOnce(new Error("unavailable"));
    await claim({product_id:PRODUCT_ID,variant_id:VARIANT_ID});
    expect(mocks.sendEmail.mock.calls[0][0].templateData.freeClaim).toBe(true);
    expect(mocks.sendEmail.mock.calls[0][0].templateData.freeClaimReward).toBeUndefined();
    mocks.authHeader="";ORDER_OWNER.user_id=null;ORDER_OWNER.guest_email="guest@example.com";
    mocks.readReward.mockClear();mocks.sendEmail.mockClear();
    await claim({product_id:PRODUCT_ID,variant_id:VARIANT_ID,email:"guest@example.com"});
    expect(mocks.readReward).not.toHaveBeenCalled();
    expect(mocks.sendEmail.mock.calls[0][0].templateData.freeClaimReward).toBeUndefined();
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

describe("fix round 1 (I1) — a guest free claim is told the truth about its account", () => {
  it("a GUEST claim sends accountCreated:false — the RPC creates no auth user", async () => {
    await claim({ product_id: PRODUCT_ID, variant_id: VARIANT_ID, email: "guest@example.com" });
    const sent = mocks.sendEmail.mock.calls.find((c) => c[0]?.templateName === "order-receipt")?.[0];
    expect(sent.templateData.isGuest).toBe(true);
    expect(sent.templateData.accountCreated).toBe(false);
    expect(sent.templateData.magicLink).toContain("token=tok-1");
  });

  it("a MEMBER claim does not say accountCreated:false — the entitlement is theirs (control)", async () => {
    mocks.authHeader = "Bearer jwt-token";
    ORDER_OWNER.user_id = USER_ID;
    ORDER_OWNER.guest_email = null;
    await claim({ product_id: PRODUCT_ID, variant_id: VARIANT_ID });
    const sent = mocks.sendEmail.mock.calls.find((c) => c[0]?.templateName === "order-receipt")?.[0];
    expect(sent.templateData.isGuest).toBe(false);
    expect(sent.templateData.accountCreated).not.toBe(false);
  });
});

describe("fix round 1 (M2) — a replayed key cannot redirect the receipt", () => {
  it("a guest replay with a DIFFERENT email sends nothing", async () => {
    // The RPC replay branch returned an order that was claimed by someone else.
    ORDER_OWNER.guest_email = "victim@example.com";
    const res = await claim({ product_id: PRODUCT_ID, variant_id: VARIANT_ID, email: "attacker@example.com" });
    expect(res.order_id).toBe(ORDER_ID);
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("a guest claim on a MEMBER's order sends nothing", async () => {
    ORDER_OWNER.user_id = USER_ID;
    ORDER_OWNER.guest_email = null;
    await claim({ product_id: PRODUCT_ID, variant_id: VARIANT_ID, email: "guest@example.com" });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("a signed-in claim on SOMEONE ELSE's order sends nothing", async () => {
    mocks.authHeader = "Bearer jwt-token";
    ORDER_OWNER.user_id = "44444444-4444-4444-8444-444444444444";
    ORDER_OWNER.guest_email = null;
    await claim({ product_id: PRODUCT_ID, variant_id: VARIANT_ID });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("the owner's own replay still sends, to the ORDER's address (negative control)", async () => {
    ORDER_OWNER.guest_email = "guest@example.com";
    await claim({ product_id: PRODUCT_ID, variant_id: VARIANT_ID, email: "  Guest@Example.com " });
    const sent = mocks.sendEmail.mock.calls.find((c) => c[0]?.templateName === "order-receipt")?.[0];
    expect(sent?.recipientEmail).toBe("guest@example.com");
  });
});

describe("fix round 1 (M3) — a hanging mailer never holds the claim response", () => {
  it("returns the claim within the send timeout even if the mailer never resolves", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      mocks.sendEmail.mockReturnValue(new Promise(() => {}));
      let result: unknown = "pending";
      claim({ product_id: PRODUCT_ID, variant_id: VARIANT_ID, email: "guest@example.com" }).then(
        (r: unknown) => (result = r),
      );
      await vi.advanceTimersByTimeAsync(3_100);
      expect(result).toEqual({ order_id: ORDER_ID, guest_token: "tok-1" });
      expect(mocks.sendEmail).toHaveBeenCalled();
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      vi.useRealTimers();
    }
  });

  it("a fast mailer does not wait for the timeout (control)", async () => {
    vi.useFakeTimers();
    try {
      let result: unknown = "pending";
      claim({ product_id: PRODUCT_ID, variant_id: VARIANT_ID, email: "guest@example.com" }).then(
        (r: unknown) => (result = r),
      );
      await vi.advanceTimersByTimeAsync(0);
      expect(result).toEqual({ order_id: ORDER_ID, guest_token: "tok-1" });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("C-RECEIPT — the caught receipt promise continues on its own request", () => {
  it("registers exactly one already-caught promise on the request context", async () => {
    const registered: Array<Promise<unknown>> = [];
    mocks.continueAfterResponse.mockImplementation((promise: Promise<unknown>) => {
      registered.push(promise);
      return "registered";
    });

    const res = await claim({
      product_id: PRODUCT_ID,
      variant_id: VARIANT_ID,
      email: "guest@example.com",
    });

    expect(res).toEqual({ order_id: ORDER_ID, guest_token: "tok-1" });
    expect(mocks.continueAfterResponse).toHaveBeenCalledTimes(1);
    expect(registered).toHaveLength(1);
    // The registered promise is the CAUGHT one: it settles, so a mailer
    // failure can never surface as an unhandled rejection on the runtime.
    await expect(registered[0]).resolves.toBeUndefined();
  });

  it("registers the promise even when the mailer is still hanging (bounded, not awaited)", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      mocks.sendEmail.mockReturnValue(new Promise(() => {}));
      let result: unknown = "pending";
      claim({ product_id: PRODUCT_ID, variant_id: VARIANT_ID, email: "guest@example.com" }).then(
        (r: unknown) => (result = r),
      );
      await vi.advanceTimersByTimeAsync(0);
      // Registered BEFORE the race resolves — the continuation is what keeps
      // the send alive; the response does not wait for it.
      expect(mocks.continueAfterResponse).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(3_100);
      expect(result).toEqual({ order_id: ORDER_ID, guest_token: "tok-1" });
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      vi.useRealTimers();
    }
  });

  it("reports the limit honestly when the runtime has no context (control)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      mocks.continueAfterResponse.mockReturnValue("unsupported");
      const res = await claim({
        product_id: PRODUCT_ID,
        variant_id: VARIANT_ID,
        email: "guest@example.com",
      });
      // The shopper keeps the claim; the runtime limit is stated, not hidden.
      expect(res).toEqual({ order_id: ORDER_ID, guest_token: "tok-1" });
      expect(warn).toHaveBeenCalledWith(
        "[free-claim] no request context; receipt continuation is best-effort only",
      );
    } finally {
      warn.mockRestore();
    }
  });

  it("registers nothing for a claim that never committed (negative control)", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "OUT_OF_STOCK" } });
    await expect(
      claim({ product_id: PRODUCT_ID, variant_id: VARIANT_ID, email: "guest@example.com" }),
    ).rejects.toThrow();
    expect(mocks.continueAfterResponse).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });
});
