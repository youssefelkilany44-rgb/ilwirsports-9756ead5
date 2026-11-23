import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateOrderStatusCore } from "@/lib/admin.functions";

vi.mock("@/lib/notify.server", () => ({
  notifyUsers: vi.fn().mockResolvedValue({ ok: true }),
}));

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const STAFF_ID = "22222222-2222-4222-8222-222222222222";

type MockOpts = {
  roles?: string[];
  roleError?: string | null;
  prev?: any;
  updateData?: any;
  updateError?: { message: string } | null;
};

// Same double shape as src/test/admin-order-status-cas.test.ts so the two
// suites stay comparable.
function makeMockAdmin(opts: MockOpts = {}) {
  const { roles = ["admin"], roleError = null, prev = null, updateData = null, updateError = null } =
    opts;
  const calls = {
    eq: [] as Array<[string, unknown]>,
    updatePayload: null as any,
    selectArgs: [] as string[],
    rpc: [] as Array<{ fn: string; args: Record<string, unknown> }>,
    inserts: [] as any[],
  };

  const admin: any = {
    __calls: calls,
    from: (table: string) => {
      if (table === "order_items" || table === "order_entitlements") {
        return { select: () => ({ eq: async () => ({ data: table === "order_items" ? [{ id: "legacy-line" }] : [], error: null }) }) };
      }
      if (table === "user_roles") {
        return {
          select: (_cols: string) => ({
            eq: (_col: string, _val: unknown) => {
              if (roleError) return Promise.resolve({ data: null, error: { message: roleError } });
              return Promise.resolve({ data: roles.map((r) => ({ role: r })), error: null });
            },
          }),
        };
      }
      if (table === "orders") {
        return {
          select: (cols: string) => {
            calls.selectArgs.push(cols);
            return {
              eq: (_col: string, _val: unknown) => ({
                maybeSingle: () => Promise.resolve({ data: prev, error: null }),
              }),
            };
          },
          update: (payload: any) => {
            calls.updatePayload = payload;
            const firstEq: any = (col: string, val: unknown) => {
              calls.eq.push([col, val]);
              const second: any = {
                eq: (col2: string, val2: unknown) => {
                  calls.eq.push([col2, val2]);
                  return {
                    select: (cols: string) => {
                      calls.selectArgs.push(cols);
                      return {
                        maybeSingle: () => Promise.resolve({ data: updateData, error: updateError }),
                      };
                    },
                  };
                },
                then: (resolve: (v: unknown) => void) => resolve({ error: null }),
              };
              return second;
            };
            return { eq: firstEq };
          },
        };
      }
      if (table === "store_audit_log") {
        return {
          insert: (row: any) => {
            calls.inserts.push(row);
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
    rpc: (fn: string, args: Record<string, unknown>) => {
      calls.rpc.push({ fn, args });
      return Promise.resolve({ error: null });
    },
  };
  return admin;
}

describe("D3-F4: updateOrderStatusCore must not be able to mark an order refunded", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(["refund_requested", "cancelled"] as const)(
    "rejects %s -> refunded even though the transition graph otherwise allows it",
    async (prevStatus) => {
      const admin = makeMockAdmin({
        prev: { status: prevStatus, tracking_number: null },
        updateData: { user_id: "cust-1", status: "refunded", tracking_number: null },
      });
      await expect(
        updateOrderStatusCore(admin, { id: ORDER_ID, status: "refunded" }, { userId: STAFF_ID }),
      ).rejects.toThrow(/refund workflow/i);
      // The write never happened: no provider refund, no commission reversal,
      // no restock ran, so the order must not have been touched.
      expect(admin.__calls.updatePayload).toBeNull();
    },
  );

  it("names the refund workflow so an operator knows where to go", async () => {
    const admin = makeMockAdmin({ prev: { status: "refund_requested", tracking_number: null } });
    await expect(
      updateOrderStatusCore(admin, { id: ORDER_ID, status: "refunded" }, { userId: STAFF_ID }),
    ).rejects.toThrow(/store_refund_order|admin Refund action/);
  });

  it("still allows ordinary fulfilment transitions (paid -> packed)", async () => {
    const admin = makeMockAdmin({
      prev: { status: "paid", tracking_number: null },
      updateData: { user_id: "cust-1", status: "packed", tracking_number: null },
    });
    await expect(
      updateOrderStatusCore(admin, { id: ORDER_ID, status: "packed" }, { userId: STAFF_ID }),
    ).resolves.toEqual({ ok: true });
    expect(admin.__calls.updatePayload).toMatchObject({ status: "packed" });
  });

  it("still allows ordinary fulfilment transitions (packed -> shipped)", async () => {
    const admin = makeMockAdmin({
      prev: { status: "packed", tracking_number: null },
      updateData: { user_id: "cust-1", status: "shipped", tracking_number: "TRK1" },
    });
    await expect(
      updateOrderStatusCore(
        admin,
        { id: ORDER_ID, status: "shipped", tracking_number: "TRK1" },
        { userId: STAFF_ID },
      ),
    ).resolves.toEqual({ ok: true });
    expect(admin.__calls.updatePayload).toMatchObject({ status: "shipped" });
  });
});
