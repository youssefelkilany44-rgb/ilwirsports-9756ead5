/**
 * 022 / C2-02 — the MCP `store_update_order_status` preview refuses shipment
 * fields a digital-only order cannot carry, and refuses a non-https link, before
 * it shows the change. A refused preview must never reach the confirm step.
 *
 * Evidence class: LOCAL_TESTED (fake Supabase client, no live database).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const STAFF = "44444444-4444-4444-8444-444444444444";
const ORDER = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";

const DIGITAL_QUOTE = {
  lines: [{ variant_id: "v-pdf", product_kind: "power_up", delivery_method: "download" }],
};
const PHYSICAL_QUOTE = {
  lines: [{ variant_id: "v-jersey", product_kind: "physical", delivery_method: "shipping" }],
};

const db = {
  order: null as Record<string, unknown> | null,
  itemRows: [{ id: "physical-line" }] as Array<{ id: string }>,
  entitlementRows: [] as Array<{ id: string; kind: string }>,
  writes: 0,
};

function fakeClient() {
  return {
    rpc: (fn: string, params: { _role?: string }) =>
      Promise.resolve({ data: fn === "has_role" ? params._role === "store_manager" : null, error: null }),
    from: (table: string) => {
      if (table === "orders") {
        return {
          select: () => ({
            eq: () => ({ maybeSingle: () => Promise.resolve({ data: db.order, error: null }) }),
          }),
          update: () => {
            db.writes += 1;
            return {
              eq: () => ({ eq: () => ({ select: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }) }) }),
            };
          },
        };
      }
      if (table === "order_items" || table === "order_entitlements") {
        return { select: () => ({ eq: async () => ({ data: table === "order_items" ? db.itemRows : db.entitlementRows, error: null }) }) };
      }
      return {
        insert: () => Promise.resolve({ error: null }),
        select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }) }),
      };
    },
  };
}

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => fakeClient()) }));
vi.mock("@/lib/admin.functions", () => ({
  updateOrderStatusCore: vi.fn(async () => ({ ok: true })),
}));

const ctx = {
  isAuthenticated: () => true,
  getUserId: () => STAFF,
  getToken: () => "token",
} as any;

beforeEach(() => {
  vi.clearAllMocks();
  db.writes = 0;
  db.itemRows = [{ id: "physical-line" }];
  db.entitlementRows = [];
  process.env.SUPABASE_URL = "https://proj.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "svc";
  process.env.SUPABASE_PUBLISHABLE_KEY = "pub";
});

async function run(input: Record<string, unknown>) {
  const { storeUpdateOrderStatus } = await import("@/lib/store-order-ops.server");
  return storeUpdateOrderStatus(ctx, {
    order_id: ORDER,
    status: "shipped",
    dry_run: true,
    ...input,
  } as any);
}

describe("C2-02 MCP store_update_order_status refusals", () => {
  it("NEGATIVE CONTROL: a preview with tracking on a digital-only order is refused before the change is shown", async () => {
    db.order = { id: ORDER, status: "packed", tracking_number: null, carrier: null, user_id: null, commerce_quote: DIGITAL_QUOTE };
    const res: any = await run({ tracking_number: "QAD3TRACK0001", carrier: "J&T Express" });
    expect(res.ok).toBe(false);
    expect(res.code).toBe("digital_only_order");
    expect(res.message).toMatch(/physical item/i);
    expect(db.writes).toBe(0);
  });

  it("refuses a non-https tracking link on a physical order even in preview", async () => {
    db.order = { id: ORDER, status: "packed", tracking_number: null, carrier: null, user_id: null, commerce_quote: PHYSICAL_QUOTE };
    const res: any = await run({ tracking_number: "630123", tracking_url: "http://www.jtexpress.my/track" });
    expect(res.ok).toBe(false);
    expect(res.code).toBe("tracking_url_not_https");
  });

  it("CONTROL: a physical preview with an https link shows the change (dry run, no write)", async () => {
    db.order = { id: ORDER, status: "packed", tracking_number: null, carrier: null, user_id: null, commerce_quote: PHYSICAL_QUOTE };
    const res: any = await run({ tracking_number: "630123", carrier: "J&T Express", tracking_url: "https://www.jtexpress.my/track" });
    expect(res.ok).toBe(true);
    expect(res.data.dry_run).toBe(true);
    expect(res.data.would_update.tracking_number).toBe("630123");
    expect(db.writes).toBe(0);
  });
});

describe("Spec 037-02 MCP preview refuses entitlement-only competition delivery", () => {
  it("shows a specific refusal without a confirm step or writes", async () => {
    db.order = { id: ORDER, status: "packed", tracking_number: null, user_id: null, commerce_quote: null };
    db.itemRows = [];
    db.entitlementRows = [{ id: "flex-entitlement", kind: "flex_entry" }];
    const res: any = await run({ tracking_number: "FAKE-SHIP", carrier: "J&T Express" });
    expect(res.ok).toBe(false);
    expect(res.code).toBe("entitlement_only_not_shippable");
    expect(res.message).toMatch(/league\/competition entitlement-only/i);
    expect(db.writes).toBe(0);
  });
});
