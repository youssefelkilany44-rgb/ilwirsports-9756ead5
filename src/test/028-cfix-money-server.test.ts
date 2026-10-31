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
const h = vi.hoisted(() => ({
  roles: ["admin"] as string[],
  order: {
    id: "11111111-1111-4111-8111-111111111111",
    status: "refund_requested",
    user_id: null,
    guest_email: null,
  },
  writes: [] as Record<string, unknown>[],
  settings: null as Record<string, unknown> | null,
  settingsError: null as { message: string } | null,
  settingsThrows: false,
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
    from(table: string) {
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

import { transitionOrder } from "@/lib/store-admin.functions";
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
  h.settings = {
    duitnow_enabled: true,
    duitnow_qr_verified_at: "2026-11-01T00:00:00Z",
    duitnow_qr_image_url: "https://verified.invalid/current-qr",
    duitnow_account_name: "Merchant",
  };
  h.settingsError = null;
  h.settingsThrows = false;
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

  it("fails closed for missing settings, query errors and thrown transport errors", async () => {
    h.settings = null;
    await expect((getDuitnowQrPublicUrl as unknown as () => Promise<unknown>)()).resolves.toEqual({
      url: null,
    });
    h.settingsError = { message: "unavailable" };
    await expect((getDuitnowQrPublicUrl as unknown as () => Promise<unknown>)()).resolves.toEqual({
      url: null,
    });
    h.settingsThrows = true;
    await expect((getDuitnowQrPublicUrl as unknown as () => Promise<unknown>)()).resolves.toEqual({
      url: null,
    });
  });
});
