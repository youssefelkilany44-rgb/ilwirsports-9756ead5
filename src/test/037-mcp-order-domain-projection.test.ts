import { beforeEach, describe, expect, it, vi } from "vitest";
import getOrderTool, { projectOrderFulfilment } from "@/lib/mcp/tools/store-get-order";

const state = vi.hoisted(() => ({
  role: { ok: true, role: "store_manager", userId: "actor" } as any,
  detail: { ok: true, data: {} } as any,
  refusal: null as null | { code: string; message: string },
  classificationThrows: false,
  guardCalls: 0,
  coreCalls: 0,
  classificationCalls: 0,
}));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: vi.fn(async () => { state.guardCalls++; return state.role; }),
  guardStaffError: (g: any) => ({ isError: true, structuredContent: { error: { code: g.code } } }),
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  supabaseServiceRole: () => ({ boundary: "role_checked_only" }),
  errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { code, message } } }),
}));
vi.mock("@/lib/store-order-ops.server", () => ({
  storeGetOrder: async () => { state.coreCalls++; return state.detail; },
  storeToolResult: (r: any, label: string) => r.ok
    ? { structuredContent: { [label]: r.data } }
    : { isError: true, structuredContent: { error: { code: r.code } } },
}));
vi.mock("@/lib/store/order-entitlement-fulfilment.server", () => ({
  entitlementOnlyFulfilmentRefusal: async () => {
    state.classificationCalls++;
    if (state.classificationThrows) throw new Error("private db details");
    return state.refusal;
  },
}));

const order_id = "62128b1b-fbcf-4083-9519-fd67af6777f2";
const base = {
  id: order_id, status: "paid", payment_mode: "sandbox",
  allowed_next_statuses: ["packed", "cancelled", "refund_requested"],
  items: [] as any[], entitlements: [], source_entitlement_present: false,
};
beforeEach(() => {
  state.role = { ok: true, role: "store_manager", userId: "actor" };
  state.detail = { ok: true, data: { ...base } };
  state.refusal = null;
  state.classificationThrows = false;
  state.guardCalls = 0;
  state.coreCalls = 0;
  state.classificationCalls = 0;
});

describe("Spec037 MCP order domain projection (P0 shipping-entitlement safety)", () => {
  it("hides every parcel next status for a paid sandbox competition entitlement", async () => {
    state.refusal = { code: "entitlement_only_not_shippable", message: "Not a parcel" };
    state.detail.data.source_entitlement_present = true;
    state.detail.data.order_family = "flex_league";
    const res = await (getOrderTool as any).handler({ order_id }, {});
    const order = res.structuredContent.order;
    expect(order.business_domain).toBe("competition_entitlement");
    expect(order.allowed_next_statuses).toEqual([]);
    expect(order.parcel_fulfilment_allowed).toBe(false);
    expect(order.line_kinds).toContain("competition_entitlement");
    expect(order.payment_mode).toBe("sandbox");
    expect(order.order_family).toBe("flex_league");
    expect(order.finance_note).toMatch(/not a captured live/);
    expect(state.classificationCalls).toBe(1);
  });
  it("also forbids parcel actions for mixed competition+merchandise baskets", () => {
    const out = projectOrderFulfilment({
      ...base, items: [{ product: { kind: "physical" } }],
    }, true);
    expect(out.business_domain).toBe("competition_mixed");
    expect(out.allowed_next_statuses).toEqual([]);
  });
  it("preserves valid physical merchandise transitions only if item types are verified", () => {
    const out = projectOrderFulfilment({
      ...base, items: [{ product: { kind: "physical" } }, { product: { kind: "physical" } }],
    }, false);
    expect(out.business_domain).toBe("physical_merchandise");
    expect(out.allowed_next_statuses).toContain("packed");
    expect(out.parcel_fulfilment_allowed).toBe(true);
  });
  it("fails closed for zero-item or unknown line classification", () => {
    const out = projectOrderFulfilment(base, false);
    expect(out.business_domain).toBe("unclassified");
    expect(out.allowed_next_statuses).not.toContain("packed");
    expect(out.parcel_fulfilment_allowed).toBe(false);
  });
  it("does not recommend shipping for digital products", () => {
    const out = projectOrderFulfilment({
      ...base, items: [{ product: { kind: "digital_download" } }],
    }, false);
    expect(out.business_domain).toBe("digital_or_entitlement");
    expect(out.allowed_next_statuses).not.toContain("packed");
  });
  it("rejects unauthorized readers without loading orders or entitlements", async () => {
    state.role = { ok: false, code: "forbidden" };
    const out = await (getOrderTool as any).handler({ order_id }, {});
    expect(out.structuredContent.error.code).toBe("forbidden");
    expect(state.coreCalls).toBe(0);
    expect(state.classificationCalls).toBe(0);
  });
  it("returns an explicit error if authoritative entitlements cannot be read", async () => {
    state.classificationThrows = true;
    const out = await (getOrderTool as any).handler({ order_id }, {});
    expect(out.structuredContent.error.code).toBe("order_classification_unavailable");
    expect(JSON.stringify(out)).not.toContain("private db details");
  });
  it("never turns an upstream order-read failure into success", async () => {
    state.detail = { ok: false, code: "not_found", message: "No order" };
    const out = await (getOrderTool as any).handler({ order_id }, {});
    expect(out.structuredContent.error.code).toBe("not_found");
    expect(state.classificationCalls).toBe(0);
  });
  it("refuses when two authoritative entitlement reads disagree", async () => {
    state.detail.data.source_entitlement_present = true;
    const out = await (getOrderTool as any).handler({ order_id }, {});
    expect(out.structuredContent.error.code).toBe("order_classification_unavailable");
  });
  it("does not recommend parcel actions for an unresolved zero-value order", () => {
    const out = projectOrderFulfilment({...base,order_family:"review",items:[{product:{kind:"physical"}}]},false);
    expect(out.parcel_fulfilment_allowed).toBe(false);
    expect(out.classification_complete).toBe(false);
  });
  it("exposes a strict UUID schema, not arbitrary order identifiers", () => {
    expect((getOrderTool as any).inputSchema.order_id.safeParse("not an order").success).toBe(false);
  });
});
