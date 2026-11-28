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
  entitlements?: { id: string; kind: string }[];
  entitlementError?: string;
  prev?: any;
  updateData?: any;
  updateError?: { message: string } | null;
};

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
      if (table === "user_roles") {
        return {
          select: (_cols: string) => ({
            eq: (_col: string, _val: unknown) => {
              if (roleError) return Promise.resolve({ data: null, error: { message: roleError } });
              return Promise.resolve({
                data: roles.map((r) => ({ role: r })),
                error: null,
              });
            },
          }),
        };
      }
      if (table === "order_entitlements") {
        return { select: () => ({ eq: async () => ({ data: opts.entitlementError ? null : (opts.entitlements ?? []), error: opts.entitlementError ? { message: opts.entitlementError } : null }) }) };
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
                        maybeSingle: () =>
                          Promise.resolve({ data: updateData, error: updateError }),
                      };
                    },
                  };
                },
                // stampOrderShipment path: update(values).eq("id", ...) awaited directly.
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
      // Fallback for any other table: no-op success.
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

describe("PACKET-A1: Admin Order Status Transition CAS & Concurrency Guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("Test 1: Successful transition (paid -> packed) passes CAS and returns { ok: true }", async () => {
    const admin = makeMockAdmin({
      roles: ["admin"],
      prev: { status: "paid", tracking_number: null },
      updateData: { user_id: "cust-1", status: "packed", tracking_number: null },
    });
    const res = await updateOrderStatusCore(
      admin,
      { id: ORDER_ID, status: "packed" },
      { userId: STAFF_ID },
    );
    expect(res).toEqual({ ok: true });
    // CAS enforced: both id and prev-status filters present.
    expect(admin.__calls.eq).toContainEqual(["id", ORDER_ID]);
    expect(admin.__calls.eq).toContainEqual(["status", "paid"]);
    expect(admin.__calls.updatePayload).toMatchObject({ status: "packed" });
  });

  it("Test 2: Conflict detection — 0 rows matched throws ORDER_STATUS_CONFLICT", async () => {
    const admin = makeMockAdmin({
      roles: ["store_manager"],
      prev: { status: "paid", tracking_number: null },
      updateData: null,
      updateError: null,
    });
    await expect(
      updateOrderStatusCore(admin, { id: ORDER_ID, status: "packed" }, { userId: STAFF_ID }),
    ).rejects.toThrow(/ORDER_STATUS_CONFLICT/);
    // The CAS filter was still applied — the conflict came from the guard, not a missing filter.
    expect(admin.__calls.eq).toContainEqual(["status", "paid"]);
  });

  it("Test 3: Illegal transition (packed -> paid) is rejected by checkOrderTransition before update", async () => {
    const admin = makeMockAdmin({
      roles: ["admin"],
      prev: { status: "packed", tracking_number: null },
      updateData: { user_id: "cust-1", status: "paid", tracking_number: null },
    });
    await expect(
      updateOrderStatusCore(admin, { id: ORDER_ID, status: "paid" }, { userId: STAFF_ID }),
    ).rejects.toThrow(/cannot move an order from packed to paid/);
    // Rejected before the update ran.
    expect(admin.__calls.updatePayload).toBeNull();
  });

  it.each(["pending", "pending_review"])("rejects staff-only %s -> paid without verified payment", async (status) => {
    const admin = makeMockAdmin({ prev: { status, tracking_number: null } });
    await expect(updateOrderStatusCore(admin, { id: ORDER_ID, status: "paid" }, { userId: STAFF_ID }))
      .rejects.toThrow(/payment.*verified/i);
    expect(admin.__calls.updatePayload).toBeNull();
  });

  it("Test 4: Missing order throws 'Order not found'", async () => {
    const admin = makeMockAdmin({
      roles: ["admin"],
      prev: null,
      updateData: null,
    });
    await expect(
      updateOrderStatusCore(admin, { id: ORDER_ID, status: "packed" }, { userId: STAFF_ID }),
    ).rejects.toThrow("Order not found");
  });

  it("Test 5: Staff assertion rejects non-staff roles", async () => {
    const admin = makeMockAdmin({
      roles: ["user"],
      prev: { status: "paid", tracking_number: null },
      updateData: { user_id: "cust-1", status: "packed", tracking_number: null },
    });
    await expect(
      updateOrderStatusCore(admin, { id: ORDER_ID, status: "packed" }, { userId: STAFF_ID }),
    ).rejects.toThrow("Staff access required");
  });
});

 it("refuses parcel fulfillment for competition entitlements or unavailable classification", async () => {
  for (const opts of [{entitlements:[{id:"x",kind:"league"}]},{entitlementError:"offline"}]) {
   const db=makeMockAdmin({ ...opts, prev:{status:"paid"}, updateData:{status:"packed"}});
   await expect(updateOrderStatusCore(db,{id:ORDER_ID,status:"packed"},{userId:STAFF_ID})).rejects.toThrow();
   expect(db.__calls.updatePayload).toBeNull();
  }
 });
