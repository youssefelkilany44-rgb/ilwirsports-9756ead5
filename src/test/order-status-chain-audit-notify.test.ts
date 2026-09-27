import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  recordOrderStatusSideEffects,
  orderStatusTitle,
  type OrderStatusAdminLike,
  type OrderStatusHop,
} from "@/lib/order-status-side-effects";
import { checkOrderTransition } from "@/lib/order-transitions";

/**
 * 006 S-A01/S-A02: the `paid -> packed -> shipped -> delivered` chain with
 * audit rows and customer notifications — proven BEHAVIOURALLY, not by
 * reading source. The fake admin transport records every insert/rpc; the
 * suite drives the extracted production function every hop.
 *
 * S-A01 note: the state machine permits paid->packed (asserted below), the
 * order page surfaces the server message (`toast.error(e?.message)`), and a
 * live paid-order reproduction stays owner-gated (no agent touches a real
 * customer order). What shipped here: the audit insert can no longer fail
 * silently — it is captured loudly server-side.
 */

vi.mock("@/lib/notify.server", () => ({
  notifyUsers: vi.fn(async () => ({ ok: true, history: 1 })),
}));

import { notifyUsers } from "@/lib/notify.server";

type Insert = { table: string; row: Record<string, unknown> };
type Rpc = { fn: string; args: Record<string, unknown> };

function makeFakeAdmin(opts?: { auditError?: string; rpcError?: string }): OrderStatusAdminLike & {
  inserts: Insert[];
  rpcs: Rpc[];
} {
  const inserts: Insert[] = [];
  const rpcs: Rpc[] = [];
  return {
    inserts,
    rpcs,
    from: (table: string) => ({
      insert: async (row: Record<string, unknown>) => {
        inserts.push({ table, row });
        return opts?.auditError && table === "store_audit_log"
          ? { error: { message: opts.auditError } }
          : { error: null };
      },
    }),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      rpcs.push({ fn, args });
      return { error: opts?.rpcError === fn ? { message: `${fn} failed` } : null };
    },
  };
}

const hop = (over: Partial<OrderStatusHop> = {}): OrderStatusHop => ({
  orderId: "ord_chain_1",
  actorId: "admin_1",
  prevStatus: "paid",
  prevTrackingNumber: null,
  nextStatus: "packed",
  userId: "member_1",
  ...over,
});

describe("S-A01: Mark Packed is a legal transition with a visible server error path", () => {
  it("paid -> packed is allowed by the server state machine", () => {
    expect(checkOrderTransition("paid", "packed")).toEqual({ ok: true, noop: false });
  });

  it("an illegal hop is refused with a message the UI surfaces (not a blank failure)", () => {
    const bad = checkOrderTransition("pending", "delivered");
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.reason).toContain("cannot move an order from pending to delivered");
  });

  it("the order page toasts the server message, never a bare 'Something went wrong'", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/routes/admin.orders.$id.tsx", "utf8");
    expect(src).toContain("toast.error(e?.message ??");
    const idx = src.indexOf("Could not update order status");
    expect(idx).toBeGreaterThan(-1);
    expect(src).not.toMatch(/toast\.error\("Something went wrong/);
  });
});

describe("S-A02: every chain hop writes an audit row naming the actor", () => {
  const chain: Array<[string, string]> = [
    ["paid", "packed"],
    ["packed", "shipped"],
    ["shipped", "delivered"],
  ];

  it("paid -> packed -> shipped -> delivered: each hop passes the gate and writes audit + notify", async () => {
    const admin = makeFakeAdmin();
    let prev: string | null = "paid";
    let prevTracking: string | null = null;
    for (const [from, to] of chain) {
      expect(checkOrderTransition(prev, to)).toEqual({ ok: true, noop: false });
      const tracking = to === "shipped" ? "TRK-123" : undefined;
      const res = await recordOrderStatusSideEffects(admin, {
        orderId: "ord_chain_1",
        actorId: "admin_1",
        prevStatus: prev,
        prevTrackingNumber: prevTracking,
        nextStatus: to,
        trackingNumber: tracking,
        userId: "member_1",
      });
      expect(res.auditWriteOk).toBe(true);
      expect(res.notified).toBe(true);
      prev = to;
      if (tracking) prevTracking = tracking;
    }
    const audits = admin.inserts.filter((i) => i.table === "store_audit_log");
    expect(audits).toHaveLength(3);
    expect(audits[0].row).toMatchObject({
      actor: "admin_1",
      action: "order_status_change",
      entity: "order",
      entity_id: "ord_chain_1",
    });
    expect((audits[0].row.before as any).status).toBe("paid");
    expect((audits[0].row.after as any).status).toBe("packed");
    expect((audits[2].row.after as any).status).toBe("delivered");
  });

  it("Mark Packed hop: audit before/after + customer notification carry the transition", async () => {
    const admin = makeFakeAdmin();
    await recordOrderStatusSideEffects(admin, hop());
    const createNotif = admin.rpcs.find((r) => r.fn === "create_notification");
    expect(createNotif?.args).toMatchObject({
      _user_id: "member_1",
      _type: "order_update",
      _title: "Order packed",
      _link: "/orders",
    });
    expect(vi.mocked(notifyUsers)).toHaveBeenCalledWith(
      expect.objectContaining({
        userIds: ["member_1"],
        title: orderStatusTitle("packed"),
        dedupeKey: "order_status_packed:ord_chain_1",
      }),
    );
  });

  it("shipped hop with tracking: support thread + tracking in both notification legs", async () => {
    const admin = makeFakeAdmin();
    await recordOrderStatusSideEffects(
      admin,
      hop({ prevStatus: "packed", nextStatus: "shipped", trackingNumber: "TRK-123" }),
    );
    const support = admin.rpcs.find((r) => r.fn === "post_order_support_message");
    expect(support?.args._body).toContain("TRK-123");
    const createNotif = admin.rpcs.find((r) => r.fn === "create_notification");
    expect(createNotif?.args._body).toContain("TRK-123");
    expect(vi.mocked(notifyUsers)).toHaveBeenCalledWith(
      expect.objectContaining({
        body: "Tracking number: TRK-123",
        dedupeKey: "order_shipped:ord_chain_1",
      }),
    );
  });

  it("guest order (user_id null): audit row is still written, in-app notify is skipped", async () => {
    const admin = makeFakeAdmin();
    const res = await recordOrderStatusSideEffects(admin, hop({ userId: null }));
    expect(res.auditWriteOk).toBe(true);
    expect(res.notified).toBe(false);
    expect(admin.inserts.filter((i) => i.table === "store_audit_log")).toHaveLength(1);
    expect(admin.rpcs).toHaveLength(0);
  });

  it("audit failure is captured loudly, never silent — and never blocks the transition", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const admin = makeFakeAdmin({ auditError: "relation store_audit_log does not exist" });
      const res = await recordOrderStatusSideEffects(admin, hop());
      expect(res.auditWriteOk).toBe(false);
      expect(errSpy).toHaveBeenCalledWith(
        "[order-status] audit insert failed",
        expect.stringContaining("store_audit_log"),
      );
      // Notifications still attempted: the packer already packed.
      expect(res.notified).toBe(true);
    } finally {
      errSpy.mockRestore();
    }
  });

  it("reports a resolved customer notification RPC error without rolling back fulfilment", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const admin = makeFakeAdmin({ rpcError: "create_notification" });
      const res = await recordOrderStatusSideEffects(admin, hop());
      expect(res.auditWriteOk).toBe(true);
      expect(errSpy).toHaveBeenCalledWith(
        "Non-fatal: create_notification failed",
        expect.objectContaining({ message: "create_notification failed" }),
      );
    } finally {
      errSpy.mockRestore();
    }
  });

  it("does not claim notification acceptance when history dispatch returns a failure", async () => {
    vi.mocked(notifyUsers).mockResolvedValueOnce({ ok: false, history: 0 } as never);
    const res = await recordOrderStatusSideEffects(makeFakeAdmin(), hop());
    expect(res.auditWriteOk).toBe(true);
    expect(res.notified).toBe(false);
  });

  it("does not claim delivery when every recipient preference filters the event", async () => {
    vi.mocked(notifyUsers).mockResolvedValueOnce({ ok: true, history: 0 } as never);
    const res = await recordOrderStatusSideEffects(makeFakeAdmin(), hop());
    expect(res.auditWriteOk).toBe(true);
    expect(res.notified).toBe(false);
  });

  it("reports a resolved tracking support-message error without undoing shipment", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const admin = makeFakeAdmin({ rpcError: "post_order_support_message" });
      const res = await recordOrderStatusSideEffects(
        admin,
        hop({ prevStatus: "packed", nextStatus: "shipped", trackingNumber: "TRK-123" }),
      );
      expect(res.auditWriteOk).toBe(true);
      expect(res.notified).toBe(true);
      expect(errSpy).toHaveBeenCalledWith(
        "Non-fatal: post_order_support_message failed",
        "post_order_support_message failed",
      );
    } finally {
      errSpy.mockRestore();
    }
  });
});
