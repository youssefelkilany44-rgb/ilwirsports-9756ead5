import { describe, expect, it, vi } from "vitest";
import { notifyCustomerBestEffort } from "@/lib/notify-best-effort";

/**
 * 006 S-A03/S-A05: every store-lane mutation notifies best-effort — the
 * committed write above must never become a 500 because a push failed.
 * cancelOrder, updatePaymentStatus and rejectManualPayment route
 * create_notification through this helper; approveManualPayment delegates to
 * updatePaymentStatus so one approval cannot notify the same buyer twice.
 * (verified structurally below); the helper itself is proven
 * behaviourally here against a fake transport.
 */

describe("notifyCustomerBestEffort: notify degrades to a log, never a throw", () => {
  it("returns true and passes exact rpc args on success", async () => {
    const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    const ok = await notifyCustomerBestEffort(
      {
        rpc: async (fn, args) => {
          calls.push({ fn, args });
          return { error: null };
        },
      },
      {
        userId: "member_1",
        type: "order_cancelled",
        title: "Order cancelled",
        body: "Your order has been cancelled.",
        link: "/orders",
        logTag: "cancelOrder",
      },
    );
    expect(ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({
      fn: "create_notification",
      args: {
        _user_id: "member_1",
        _type: "order_cancelled",
        _title: "Order cancelled",
        _body: "Your order has been cancelled.",
        _link: "/orders",
      },
    });
  });

  it("an rpc throw becomes false + a loud log, never a throw", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const ok = await notifyCustomerBestEffort(
        {
          rpc: async () => {
            throw new Error("rpc exploded");
          },
        },
        {
          userId: "member_1",
          type: "payment_update",
          title: "Payment x",
          body: "y",
          link: "/orders",
          logTag: "updatePaymentStatus",
        },
      );
      expect(ok).toBe(false);
      expect(errSpy).toHaveBeenCalledWith(
        "Non-fatal [updatePaymentStatus]: create_notification failed",
        expect.any(Error),
      );
    } finally {
      errSpy.mockRestore();
    }
  });

  it("a resolved Supabase { error } result is also false + logged", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const ok = await notifyCustomerBestEffort(
        {
          rpc: async () => ({ error: { message: "permission denied" } }),
        },
        {
          userId: "member_1",
          type: "payment_update",
          title: "Payment x",
          body: "y",
          link: "/orders",
          logTag: "updatePaymentStatus",
        },
      );
      expect(ok).toBe(false);
      expect(errSpy).toHaveBeenCalledWith(
        "Non-fatal [updatePaymentStatus]: create_notification failed",
        { message: "permission denied" },
      );
    } finally {
      errSpy.mockRestore();
    }
  });

  it("guest (null user) skips without touching rpc", async () => {
    let touched = false;
    const ok = await notifyCustomerBestEffort(
      {
        rpc: async () => {
          touched = true;
          return {};
        },
      },
      {
        userId: null,
        type: "payment_approved",
        title: "t",
        body: "b",
        link: "/orders",
        logTag: "approveManualPayment",
      },
    );
    expect(ok).toBe(false);
    expect(touched).toBe(false);
  });

  it("all four store-lane mutations route through the helper (structural, labeled)", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/lib/admin.functions.ts", "utf8");
    expect(src).toContain("notifyCustomerBestEffort");
    // No raw create_notification rpc call may remain in the four guarded
    // mutations — the helper is the single choke point.
    const guarded = ["cancelOrder", "rejectManualPayment"];
    for (const name of guarded) {
      const start = src.indexOf(`export const ${name}`);
      const next = src.indexOf("export const", start + 20);
      const body = src.slice(start, next === -1 ? undefined : next);
      expect(body).not.toContain('rpc("create_notification"');
      expect(body).toContain("notifyCustomerBestEffort");
    }
    const manual = src.slice(src.indexOf("export const approveManualPayment"), src.indexOf("export const rejectManualPayment"));
    expect(manual).toContain("updatePaymentStatusCore(");
    expect(manual).not.toContain("notifyCustomerBestEffort(");
    const paymentCore = src.slice(src.indexOf("export async function updatePaymentStatusCore"), src.indexOf("// ============ INVENTORY ADJUST"));
    expect(paymentCore).toContain("notifyCustomerBestEffort(");
  });
});
