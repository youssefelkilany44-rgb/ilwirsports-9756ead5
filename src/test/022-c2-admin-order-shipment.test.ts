/**
 * 022 / C2-02 — the admin fulfilment write path refuses shipment fields a
 * digital-only order cannot carry, and refuses a non-https tracking link.
 *
 * Covers `updateOrderStatusCore`, the single write path behind the admin
 * server function and the MCP `store_update_order_status` tool. The refusal
 * happens before any write, so a refused call leaves the order untouched.
 *
 * Evidence class: LOCAL_TESTED (mocked client, no live database).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateOrderStatusCore } from "@/lib/admin.functions";

vi.mock("@/lib/notify.server", () => ({
  notifyUsers: vi.fn().mockResolvedValue({ ok: true }),
}));

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const STAFF_ID = "22222222-2222-4222-8222-222222222222";

const DIGITAL_QUOTE = {
  lines: [{ variant_id: "v-pdf", product_kind: "power_up", delivery_method: "download" }],
};
const PHYSICAL_QUOTE = {
  lines: [{ variant_id: "v-jersey", product_kind: "physical", delivery_method: "shipping" }],
};

function makeAdmin(prev: Record<string, unknown> | null, domain: { items?: Array<{ id: string }>; entitlements?: Array<{ id: string; kind: string }> } = {}) {
  const calls = { updates: 0, updatePayloads: [] as any[], audits: 0 };
  const admin: any = {
    calls,
    from: (table: string) => {
      if (table === "order_items" || table === "order_entitlements") {
        return { select: () => ({ eq: async () => ({ data: table === "order_items" ? (domain.items ?? [{ id: "legacy-line" }]) : (domain.entitlements ?? []), error: null }) }) };
      }
      if (table === "user_roles") {
        return {
          select: () => ({
            eq: () => Promise.resolve({ data: [{ role: "store_manager" }], error: null }),
          }),
        };
      }
      if (table === "orders") {
        return {
          select: () => ({
            eq: () => ({ maybeSingle: () => Promise.resolve({ data: prev, error: null }) }),
          }),
          update: (payload: Record<string, unknown>) => {
            calls.updates += 1;
            calls.updatePayloads.push(payload);
            const finish = {
              select: () => ({
                maybeSingle: () =>
                  Promise.resolve({
                    data: { user_id: null, status: payload.status ?? prev?.status, tracking_number: payload.tracking_number ?? null },
                    error: null,
                  }),
              }),
            };
            return {
              eq: () => ({
                eq: () => finish,
              }),
            };
          },
        };
      }
      if (table === "store_audit_log") {
        return {
          insert: () => {
            calls.audits += 1;
            return Promise.resolve({ error: null });
          },
        };
      }
      return {
        select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }) }),
        insert: () => Promise.resolve({ error: null }),
        update: () => ({ eq: () => Promise.resolve({ error: null }) }),
      };
    },
    rpc: () => Promise.resolve({ error: null }),
  };
  return admin;
}

describe("C2-02 admin shipment write path", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("NEGATIVE CONTROL: refuses a tracking number on a digital-only order, with a clear message, and writes nothing", async () => {
    const admin = makeAdmin({ status: "packed", tracking_number: null, commerce_quote: DIGITAL_QUOTE });
    await expect(
      updateOrderStatusCore(
        admin,
        { id: ORDER_ID, status: "shipped", tracking_number: "QAD3TRACK0001", carrier: "J&T Express" },
        { userId: STAFF_ID },
      ),
    ).rejects.toThrow(/physical item/i);
    expect(admin.calls.updates).toBe(0);
    expect(admin.calls.audits).toBe(0);
  });

  it("refuses a non-https tracking link on a physical order and writes nothing", async () => {
    const admin = makeAdmin({ status: "packed", tracking_number: null, commerce_quote: PHYSICAL_QUOTE });
    await expect(
      updateOrderStatusCore(
        admin,
        { id: ORDER_ID, status: "shipped", tracking_number: "630123", tracking_url: "http://www.jtexpress.my/track" },
        { userId: STAFF_ID },
      ),
    ).rejects.toThrow(/https/i);
    expect(admin.calls.updates).toBe(0);
  });

  it("accepts a physical shipment with an https link and writes the status", async () => {
    const admin = makeAdmin({ status: "packed", tracking_number: null, commerce_quote: PHYSICAL_QUOTE });
    const res = await updateOrderStatusCore(
      admin,
      { id: ORDER_ID, status: "shipped", tracking_number: "630123", carrier: "J&T Express", tracking_url: "https://www.jtexpress.my/track" },
      { userId: STAFF_ID },
    );
    expect(res).toEqual({ ok: true });
    expect(admin.calls.updatePayloads[0]).toMatchObject({ status: "shipped", tracking_number: "630123" });
  });

  it("keeps the legacy parcel default: a pre-quote order (no commerce_quote) still accepts tracking", async () => {
    const admin = makeAdmin({ status: "packed", tracking_number: null, commerce_quote: null });
    await expect(
      updateOrderStatusCore(admin, { id: ORDER_ID, status: "shipped", tracking_number: "LEGACY-1" }, { userId: STAFF_ID }),
    ).resolves.toEqual({ ok: true });
  });
});

describe("Spec 037-02 entitlement-only finance/fulfillment separation", () => {
  it("refuses to pack a verified Flex League entry with no merchandise, before DB write", async () => {
    const admin = makeAdmin(
      { status: "paid", tracking_number: null, commerce_quote: null },
      { items: [], entitlements: [{ id: "e-flex", kind: "flex_entry" }] },
    );
    await expect(
      updateOrderStatusCore(admin, { id: ORDER_ID, status: "packed" }, { userId: STAFF_ID }),
    ).rejects.toThrow(/entitlement-only/i);
    expect(admin.calls.updates).toBe(0);
  });

  it("allows old ambiguous orders to remain available for manual parcel reconciliation", async () => {
    const admin = makeAdmin(
      { status: "packed", tracking_number: null, commerce_quote: null },
      { items: [], entitlements: [] },
    );
    await expect(
      updateOrderStatusCore(admin, { id: ORDER_ID, status: "shipped", tracking_number: "LEGACY-2" }, { userId: STAFF_ID }),
    ).resolves.toEqual({ ok: true });
  });
});
