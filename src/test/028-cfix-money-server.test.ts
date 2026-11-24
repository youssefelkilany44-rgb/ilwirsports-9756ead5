import { beforeEach, describe, expect, it, vi } from "vitest";

type MockRequest = Record<string, unknown>;
type MockChain = {
  middleware(): MockChain;
  inputValidator(fn: (data: unknown) => unknown): MockChain;
  handler(fn: (args: MockRequest) => unknown): (args?: MockRequest) => unknown;
};
type MockQuery = {
  select(): MockQuery;
  eq(): MockQuery;
  update(value: Record<string, unknown>): MockQuery;
  insert(): Promise<{ error: null }>;
  maybeSingle(): Promise<{ data: unknown; error: { message: string } | null }>;
};

const ORDER = "11111111-1111-4111-8111-111111111111";
const PRODUCT = "55555555-5555-4555-8555-555555555555";
const RAILS = { hitpay: true, whatsapp: false, duitnow: true };
const h = vi.hoisted(() => ({
  roles: ["admin"] as string[],
  order: {
    id: "11111111-1111-4111-8111-111111111111",
    status: "refund_requested",
    user_id: null,
    guest_email: null,
  },
  writes: [] as Record<string, unknown>[],
  entitlements: [] as {id:string;kind:string}[],
  entitlementError: null as {message:string}|null,
  settings: null as Record<string, unknown> | null,
  settingsError: null as { message: string } | null,
  settingsThrows: false,
  product: { id: "55555555-5555-4555-8555-555555555555", product_kind: "physical", price_cents: 1000,
    is_active: true, payment_rails: { hitpay: true, whatsapp: true, duitnow: true } },
  rpc: vi.fn(async (_name: string, _params: unknown): Promise<{ data: { ok: boolean } | null; error: { message: string } | null }> => ({ data: { ok: true }, error: null })),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (data: unknown) => data;
    const chain: MockChain = {
      middleware: () => chain,
      inputValidator: (fn: typeof validate) => {
        validate = fn;
        return chain;
      },
      handler:
        (fn: (args: MockRequest) => unknown) =>
        (args: MockRequest = {}) =>
          fn({ ...args, data: validate(args.data) }),
    };
    return chain;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => null }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/admin-audit.server", () => ({ writeAdminAudit: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: h.rpc,
    from(table: string) {
      if(table==="order_entitlements")return {select:()=>({eq:async()=>({data:h.entitlements,error:h.entitlementError})})};
      let update: Record<string, unknown> | null = null;
      const q: MockQuery = {
        select: () => q,
        eq: () => q,
        update: (value: Record<string, unknown>) => {
          update = value;
          h.writes.push(value);
          return q;
        },
        insert: async () => ({ error: null }),
        maybeSingle: async () => {
          if (table === "hitpay_settings") {
            if (h.settingsThrows) throw new Error("network down");
            return { data: h.settings, error: h.settingsError };
          }
          if (table === "orders")
            return { data: update ? { ...h.order, ...update } : h.order, error: null };
          if (table === "products") return { data: h.product, error: null };
          throw new Error(`Unexpected table ${table}`);
        },
      };
      return q;
    },
    storage: {
      from: () => ({
        getPublicUrl: () => ({ data: { publicUrl: "https://legacy.invalid/duitnow-qr.png" } }),
      }),
    },
  },
}));

import { transitionOrder, updateProductPaymentRails, bulkUpdateProductPaymentRails } from "@/lib/store-admin.functions";
import { getDuitnowQrPublicUrl } from "@/lib/orders.functions";

const caller = {
  from(table: string) {
    if (table !== "user_roles") throw new Error(`Unexpected caller table ${table}`);
    return {
      select: () => ({
        eq: async () => ({ data: h.roles.map((role) => ({ role })), error: null }),
      }),
    };
  },
};
const invoke = (to: string, from: string) =>
  (transitionOrder as unknown as (args: MockRequest) => Promise<unknown>)({
    context: { userId: "staff", supabase: caller },
    data: { order_id: ORDER, from_status: from, to },
  });

beforeEach(() => {
  h.roles = ["admin"];
  h.order = { id: ORDER, status: "refund_requested", user_id: null, guest_email: null };
  h.writes = [];
  h.entitlements=[]; h.entitlementError=null;
  h.settings = {
    duitnow_enabled: true,
    duitnow_qr_verified_at: "2026-11-01T00:00:00Z",
    duitnow_qr_image_url: "https://verified.invalid/current-qr",
    duitnow_account_name: "Merchant",
  };
  h.settingsError = null;
  h.settingsThrows = false;
  h.product.price_cents = 1000;
  h.rpc.mockReset().mockResolvedValue({ data: { ok: true }, error: null });
});

describe("product rail audit boundary", () => {
  const call = (bulk: boolean, rails = RAILS) =>
    ((bulk ? bulkUpdateProductPaymentRails : updateProductPaymentRails) as unknown as (args: MockRequest) => Promise<unknown>)({
      context: { userId: "staff", supabase: caller },
      data: { ...(bulk ? { product_ids: [PRODUCT] } : { product_id: PRODUCT }), payment_rails: rails },
    });

  it.each(["admin", "super_admin", "store_manager"])(
    "allows the UI's explicit %s edit role through to the atomic authority",
    async (role) => {
      h.roles = [role];
      await expect(call(false)).resolves.toMatchObject({ ok: true });
      expect(h.rpc).toHaveBeenCalledWith("admin_set_product_payment_rails_atomic", {
        p_actor: "staff", p_product_id: PRODUCT, p_rails: RAILS,
      });
    },
  );

  it("blocks a view-only moderator before the product or audit mutation", async () => {
    h.roles = ["moderator"];
    await expect(call(false)).rejects.toThrow(/not authorized.*edit/i);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.writes).toEqual([]);
  });

  it.each([false, true])("uses the atomic audit RPC for product rails (bulk=%s)", async (bulk) => {
    await expect(call(bulk)).resolves.toMatchObject({ ok: true });
    expect(h.rpc).toHaveBeenCalledWith("admin_set_product_payment_rails_atomic", {
      p_actor: "staff", p_product_id: PRODUCT, p_rails: RAILS,
    });
    expect(h.writes).toEqual([]);
  });

  it("does not report a single or bulk rail update as successful when atomic audit fails", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: "audit_missing" } });
    await expect(call(false)).rejects.toThrow(/product_rails_update_failed/i);
    await expect(call(true)).resolves.toMatchObject({ updated_count: 0, results: [{ product_id: PRODUCT, ok: false }] });
    expect(h.writes).toEqual([]);
  });

  it("surfaces the paid-variant refusal as product_needs_a_rail", async () => {
    h.product.price_cents = 0;
    h.rpc.mockResolvedValue({ data: null, error: { message: "product_needs_a_rail" } });
    await expect(call(false, { hitpay: false, whatsapp: false, duitnow: false })).rejects.toThrow(/\[product_needs_a_rail\]/i);
  });
});

describe("generic order transition payment boundary", () => {
  it.each(["admin", "store_manager"])(
    "refuses a %s marking a requested refund as completed",
    async (role) => {
      h.roles = [role];
      await expect(invoke("refunded", "refund_requested")).rejects.toThrow(/refund workflow/i);
      expect(h.writes).toEqual([]);
    },
  );

  it("refuses cancelled to refunded and an idempotent refunded request", async () => {
    await expect(invoke("refunded", "cancelled")).rejects.toThrow(/refund workflow/i);
    await expect(invoke("refunded", "refunded")).rejects.toThrow(/refund workflow/i);
    expect(h.writes).toEqual([]);
  });

  it("reports the refund guard with an actionable coded error", async () => {
    await expect(invoke("refunded", "refund_requested")).rejects.toThrow(
      /^\[refund_workflow_required\] .+ — .+/i,
    );
    expect(h.writes).toEqual([]);
  });

  it("refuses a competition entitlement and a failed classification read before fulfillment",async()=>{
    h.order.status="paid";
    h.entitlements=[{id:"entry",kind:"flex_entry"}];
    await expect(invoke("packed","paid")).rejects.toThrow(/cannot enter the store parcel workflow/);
    h.entitlements=[];h.entitlementError={message:"unavailable"};
    await expect(invoke("packed","paid")).rejects.toThrow(/order_classification_unavailable/);
    expect(h.writes).toEqual([]);
  });
  it("still permits a legitimate fulfilment transition and refuses a moderator", async () => {
    h.order.status = "paid";
    await expect(invoke("packed", "paid")).resolves.toMatchObject({
      ok: true,
      order: { status: "packed" },
    });
    expect(h.writes).toHaveLength(1);
    h.writes = [];
    h.roles = ["moderator"];
    await expect(invoke("packed", "paid")).rejects.toThrow(/not authorized/i);
    expect(h.writes).toEqual([]);
  });
});

describe("public DuitNow QR resolver", () => {
  it("returns the current enabled verified QR without a legacy fallback", async () => {
    await expect((getDuitnowQrPublicUrl as unknown as () => Promise<unknown>)()).resolves.toEqual({
      url: "https://verified.invalid/current-qr",
    });
    h.settings!.duitnow_qr_image_url = "https://verified.invalid/replacement";
    await expect((getDuitnowQrPublicUrl as unknown as () => Promise<unknown>)()).resolves.toEqual({
      url: "https://verified.invalid/replacement",
    });
  });

  it.each([
    ["disabled", { duitnow_enabled: false }],
    ["unverified", { duitnow_qr_verified_at: null }],
    ["no image", { duitnow_qr_image_url: null }],
    ["no account name", { duitnow_account_name: " " }],
  ])("returns no QR when %s", async (_name, change) => {
    Object.assign(h.settings!, change);
    await expect((getDuitnowQrPublicUrl as unknown as () => Promise<unknown>)()).resolves.toEqual({
      url: null,
    });
  });

  it("distinguishes unconfigured settings from read and transport failures", async () => {
    h.settings = null;
    await expect((getDuitnowQrPublicUrl as unknown as () => Promise<unknown>)()).resolves.toEqual({
      url: null,
    });
    h.settingsError = { message: "unavailable" };
    await expect((getDuitnowQrPublicUrl as unknown as () => Promise<unknown>)()).rejects.toThrow(/\[duitnow_qr_unavailable\]/i);
    h.settingsThrows = true;
    await expect((getDuitnowQrPublicUrl as unknown as () => Promise<unknown>)()).rejects.toThrow(/\[duitnow_qr_unavailable\]/i);
  });
});
