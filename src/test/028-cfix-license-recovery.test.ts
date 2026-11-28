import { beforeEach, describe, expect, it, vi } from "vitest";

const ORDER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ACTOR = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ENTITLEMENT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const LICENSE_PRODUCT = "11111111-1111-4111-8111-111111111111";
const OTHER_PRODUCT = "22222222-2222-4222-8222-222222222222";
const REASON = "Verified paid order after code replenishment";

const h = vi.hoisted(() => ({
  order: { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", status: "paid" },
  roles: [{ role: "admin" as string }],
  entitlements: [
    { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", product_id: "11111111-1111-4111-8111-111111111111", status: "awaiting_code" },
    { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", product_id: "22222222-2222-4222-8222-222222222222", status: "awaiting_code" },
  ],
  products: [
    { id: "11111111-1111-4111-8111-111111111111", metadata: { digital_type: "license_code" } },
    { id: "22222222-2222-4222-8222-222222222222", metadata: { digital_type: "pdf" } },
  ],
  events: [] as string[],
  filters: [] as Array<[string, string, unknown]>,
  issued: [] as Array<{ actorId: string; tool: string; target: string; fingerprint: string }>,
  redeemed: [] as Array<{ actorId: string; tool: string; entries: Array<{ token: string; target: string; fingerprint: string }> }>,
  auditRows: [] as Array<Record<string, unknown>>,
  rpcCalls: [] as Array<{ name: string; args: Record<string, unknown> }>,
  auditError: null as { message: string } | null,
  rpcError: null as { code?: string; message?: string } | null,
  allocationData: 1,
  clearWaitingAfterAllocation: false,
  confirmToken: "license-confirm-token-123456",
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const rows = () => {
        if (table === "user_roles") return h.roles;
        if (table === "product_entitlements") return h.entitlements;
        if (table === "products") return h.products;
        return [];
      };
      const builder: any = {
        select: () => builder,
        eq: (column: string, value: unknown) => {
          h.filters.push([table, column, value]);
          return builder;
        },
        in: () => builder,
        order: () => builder,
        maybeSingle: async () => {
          h.events.push("read_order");
          return { data: table === "orders" ? h.order : null, error: null };
        },
        insert: async (row: Record<string, unknown>) => {
          h.events.push("audit");
          h.auditRows.push(row);
          return { error: h.auditError };
        },
        then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => {
          h.events.push(`read_${table}`);
          return Promise.resolve({ data: rows(), error: null }).then(resolve, reject);
        },
      };
      return builder;
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      h.events.push("allocation_rpc");
      h.rpcCalls.push({ name, args });
      if (h.clearWaitingAfterAllocation) h.entitlements = [];
      return { data: h.allocationData, error: h.rpcError };
    },
  },
}));

vi.mock("@/lib/require-admin.server", () => ({
  hasAdminAuthority: (roles: string[]) => roles.some((role) => role === "admin" || role === "super_admin"),
}));

vi.mock("@/lib/mcp/tools/_confirm-token", () => ({
  fingerprintConfirmState: (state: { order: { id: string }; waiting: unknown[]; reason: string }) =>
    JSON.stringify(state),
  issueConfirmToken: (input: { actorId: string; tool: string; target: string; fingerprint: string }) => {
    h.issued.push(input);
    return h.confirmToken;
  },
  redeemConfirmTokens: async (
    _db: unknown,
    input: { actorId: string; tool: string; entries: Array<{ token: string; target: string; fingerprint: string }> },
  ) => {
    h.events.push("redeem");
    h.redeemed.push(input);
    const entry = input.entries[0];
    const matchingPreview = h.issued.some((issued) =>
      issued.actorId === input.actorId &&
      issued.tool === input.tool &&
      issued.target === entry?.target &&
      issued.fingerprint === entry?.fingerprint,
    );
    return matchingPreview && entry?.token === h.confirmToken
      ? { ok: true }
      : { ok: false, code: "confirmation_invalid" };
  },
}));

import { retryLicenseCodeFulfilmentForAdmin,readLicenseRecoverySummary } from "@/lib/license-code-recovery.server";

function resetFixture() {
  h.order = { id: ORDER, status: "paid" };
  h.roles = [{ role: "admin" }];
  h.entitlements = [
    { id: ENTITLEMENT, product_id: LICENSE_PRODUCT, status: "awaiting_code" },
    { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", product_id: OTHER_PRODUCT, status: "awaiting_code" },
  ];
  h.products = [
    { id: LICENSE_PRODUCT, metadata: { digital_type: "license_code" } },
    { id: OTHER_PRODUCT, metadata: { digital_type: "pdf" } },
  ];
  h.events.length = 0;
  h.filters.length = 0;
  h.issued.length = 0;
  h.redeemed.length = 0;
  h.auditRows.length = 0;
  h.rpcCalls.length = 0;
  h.auditError = null;
  h.rpcError = null;
  h.allocationData = 1;
  h.clearWaitingAfterAllocation = false;
}

beforeEach(resetFixture);

describe("R028-33 targeted license allocation recovery", () => {
  it("projects awaiting codes without issuing tokens, writing audit or allocating codes",async()=>{
    expect(await readLicenseRecoverySummary(ORDER)).toMatchObject({eligible:true,waiting_count:1});
    h.entitlements=[];
    expect(await readLicenseRecoverySummary(ORDER)).toMatchObject({eligible:false,waiting_count:0});
    expect(h.issued).toHaveLength(0);expect(h.redeemed).toHaveLength(0);expect(h.auditRows).toHaveLength(0);expect(h.rpcCalls).toHaveLength(0);
  });
  it.each(["paid", "packed", "shipped", "delivered"])(
    "previews only one %s order and issues an actor- and target-bound confirmation",
    async (status) => {
      h.order = { id: ORDER, status };
      const result = await retryLicenseCodeFulfilmentForAdmin({ order_id: ORDER, reason: REASON }, ACTOR);

      expect(result).toMatchObject({
        phase: "preview",
        order_id: ORDER,
        confirm_token: h.confirmToken,
        summary: { eligible: true, status, waiting_count: 1 },
      });
      expect(h.filters).toContainEqual(["orders", "id", ORDER]);
      expect(h.filters).toContainEqual(["product_entitlements", "order_id", ORDER]);
      expect(h.issued).toHaveLength(1);
      expect(h.issued[0]).toMatchObject({ actorId: ACTOR, target: ORDER });
      expect(h.auditRows).toHaveLength(0);
      expect(h.rpcCalls).toHaveLength(0);
    },
  );

  it.each(["paid", "packed", "shipped", "delivered"])(
    "rechecks one %s order, confirms once, audits first, and calls only its allocator",
    async (status) => {
      h.order = { id: ORDER, status };
      const preview = await retryLicenseCodeFulfilmentForAdmin({ order_id: ORDER, reason: REASON }, ACTOR);
      expect(preview.phase).toBe("preview");
      h.events.length = 0;
      h.clearWaitingAfterAllocation = true;

      const result = await retryLicenseCodeFulfilmentForAdmin({
        order_id: ORDER,
        reason: REASON,
        confirm_token: h.confirmToken,
      }, ACTOR);

      expect(result).toEqual({ phase: "completed", order_id: ORDER, waiting_count: 0, still_awaiting: false });
      expect(h.redeemed).toHaveLength(1);
      expect(h.redeemed[0]).toMatchObject({
        actorId: ACTOR,
        entries: [{ token: h.confirmToken, target: ORDER }],
      });
      expect(h.auditRows).toHaveLength(1);
      expect(h.auditRows[0]).toMatchObject({
        actor_id: ACTOR,
        action: "store.license_code_recovery_requested",
        resource_type: "orders",
        resource_id: ORDER,
        metadata: { reason: REASON, waiting_count: 1 },
      });
      expect(h.rpcCalls).toEqual([{
        name: "grant_product_entitlements_for_order",
        args: { _order_id: ORDER },
      }]);
      expect(h.events.indexOf("audit")).toBeGreaterThan(-1);
      expect(h.events.indexOf("allocation_rpc")).toBeGreaterThan(h.events.indexOf("audit"));
      expect(h.filters.filter(([table, column]) => table === "orders" && column === "id"))
        .toEqual([["orders", "id", ORDER], ["orders", "id", ORDER], ["orders", "id", ORDER]]);
    },
  );

  it("refuses a stale preview, an unauthorized actor, or an unpaid order before allocation", async () => {
    const preview = await retryLicenseCodeFulfilmentForAdmin({ order_id: ORDER, reason: REASON }, ACTOR);
    expect(preview.phase).toBe("preview");
    h.entitlements = [{ id: "ffffffff-ffff-4fff-8fff-ffffffffffff", product_id: LICENSE_PRODUCT, status: "awaiting_code" }];
    await expect(retryLicenseCodeFulfilmentForAdmin({
      order_id: ORDER,
      reason: REASON,
      confirm_token: h.confirmToken,
    }, ACTOR)).rejects.toThrow(/confirmation_invalid/i);
    expect(h.auditRows).toHaveLength(0);
    expect(h.rpcCalls).toHaveLength(0);

    resetFixture();
    h.roles = [{ role: "customer" }];
    await expect(retryLicenseCodeFulfilmentForAdmin({ order_id: ORDER, reason: REASON }, ACTOR))
      .rejects.toThrow(/forbidden/i);
    expect(h.filters.some(([table]) => table === "orders")).toBe(false);
  });

  it.each(["pending", "pending_review", "cancelled", "refunded"])(
    "refuses a %s order without issuing confirmation or allocating",
    async (status) => {
      h.order = { id: ORDER, status };
      const ineligible = await retryLicenseCodeFulfilmentForAdmin({ order_id: ORDER, reason: REASON }, ACTOR);
      expect(ineligible).toMatchObject({
        phase: "preview",
        confirm_token: null,
        summary: { eligible: false, status },
      });
      expect(h.auditRows).toHaveLength(0);
      expect(h.rpcCalls).toHaveLength(0);
    },
  );

  it("requires a fresh preview when the order advances to another settled fulfillment state", async () => {
    const preview = await retryLicenseCodeFulfilmentForAdmin({ order_id: ORDER, reason: REASON }, ACTOR);
    expect(preview.phase).toBe("preview");
    h.order = { id: ORDER, status: "shipped" };

    await expect(retryLicenseCodeFulfilmentForAdmin({
      order_id: ORDER,
      reason: REASON,
      confirm_token: h.confirmToken,
    }, ACTOR)).rejects.toThrow(/confirmation_invalid/i);
    expect(h.auditRows).toHaveLength(0);
    expect(h.rpcCalls).toHaveLength(0);
  });

  it("does not call the allocator when the required audit insert fails", async () => {
    const preview = await retryLicenseCodeFulfilmentForAdmin({ order_id: ORDER, reason: REASON }, ACTOR);
    expect(preview.phase).toBe("preview");
    h.events.length = 0;
    h.auditError = { message: "audit storage unavailable" };

    await expect(retryLicenseCodeFulfilmentForAdmin({
      order_id: ORDER,
      reason: REASON,
      confirm_token: h.confirmToken,
    }, ACTOR)).rejects.toThrow(/audit_unavailable/i);

    expect(h.redeemed).toHaveLength(1);
    expect(h.auditRows).toHaveLength(1);
    expect(h.events.indexOf("redeem")).toBeGreaterThan(-1);
    expect(h.events.indexOf("audit")).toBeGreaterThan(h.events.indexOf("redeem"));
    expect(h.rpcCalls).toHaveLength(0);
    expect(h.events).not.toContain("allocation_rpc");
  });
});
