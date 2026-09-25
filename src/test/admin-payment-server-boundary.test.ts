import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const state = vi.hoisted(() => ({
  payment: {
    status: "pending_review",
    provider: "hitpay",
    provider_ref: "provider-id",
    order_id: "order-1",
    amount_cents: 8110,
    currency: "MYR",
  },
  writes: 0,
  orderStatus: "pending_review",
  orderWrites: 0,
  statusPredicate: "",
  cancelDuringApproval: false,
  recordEvent: vi.fn(),
  alertAdmins: vi.fn().mockResolvedValue({ delivered: true }),
  role: "admin",
}));

vi.mock("@/lib/store-events.server", () => ({ recordStoreEvent: state.recordEvent }));
vi.mock("@/lib/notify-admins.server", () => ({ notifyAdmins: state.alertAdmins }));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table === "user_roles")
        return {
          select: () => ({ eq: async () => ({ data: [{ role: state.role }], error: null }) }),
        };
      if (table === "payments")
        return {
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: state.payment, error: null }) }),
          }),
          update: () => {
            state.writes++;
            throw new Error("unauthorized money write");
          },
        };
      if (table === "orders")
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { status: state.orderStatus, total_cents: 8110, currency: "MYR" },
                error: null,
              }),
            }),
          }),
          update: () => ({
            eq: (column: string, value: string) => {
              if (column !== "id" || value !== "order-1") throw new Error("order id not bound");
              return {
                eq: (statusColumn: string, status: string) => {
                  state.statusPredicate = `${statusColumn}:${status}`;
                  return {
                    select: () => ({
                      maybeSingle: async () => {
                        state.orderWrites++;
                        if (
                          state.cancelDuringApproval ||
                          state.statusPredicate !== "status:pending_review"
                        ) {
                          state.orderStatus = "cancelled";
                          return { data: null, error: null };
                        }
                        state.orderStatus = "paid";
                        return { data: { id: "order-1" }, error: null };
                      },
                    }),
                  };
                },
              };
            },
          }),
        };
      throw new Error(`unexpected ${table}`);
    },
  },
}));

import { updatePaymentStatusCore } from "@/lib/admin.functions";

describe("admin payment endpoint authority", () => {
  beforeEach(() => {
    state.writes = 0;
    state.orderStatus = "pending_review";
    state.orderWrites = 0;
    state.statusPredicate = "";
    state.cancelDuringApproval = false;
    state.recordEvent.mockClear();
    state.alertAdmins.mockClear();
    state.role = "admin";
    state.payment = {
      status: "pending_review",
      provider: "hitpay",
      provider_ref: "provider-id",
      order_id: "order-1",
      amount_cents: 8110,
      currency: "MYR",
    };
  });

  const call = (status: "succeeded" | "refunded" | "failed", provider_ref?: string) =>
    updatePaymentStatusCore(
      { id: "payment-1", status, provider_ref },
      { userId: "staff-1", supabase: {} },
    );

  it("does not promote a HitPay attempt from a staff status edit", async () => {
    await expect(call("succeeded")).rejects.toThrow(/Receipt and payment\/order/);
    expect(state.writes).toBe(0);
  });

  it("does not declare a refund without provider-verified internal context", async () => {
    state.payment.status = "succeeded";
    await expect(call("refunded")).rejects.toThrow(/verified provider refund workflow/);
    expect(state.writes).toBe(0);
  });

  it("does not downgrade an already captured payment", async () => {
    state.payment.status = "succeeded";
    await expect(call("failed")).rejects.toThrow(/Verified payment state/);
    expect(state.writes).toBe(0);
  });

  it("does not allow a store manager to attest or reverse money", async () => {
    state.role = "store_manager";
    await expect(call("succeeded")).rejects.toThrow(/Staff access required/);
    await expect(call("refunded")).rejects.toThrow(/Staff access required/);
    expect(state.writes).toBe(0);
  });

  it("cannot replace a submitted receipt through any generic payment-status edit", async () => {
    state.role = "store_manager";
    state.payment.provider = "duitnow";
    await expect(call("failed", "other-user/receipt.png")).rejects.toThrow(
      /Receipt reference is immutable/,
    );
    expect(state.writes).toBe(0);
  });

  it("never overwrites the purchase reference with a refund reference", () => {
    const core = readFileSync("src/lib/admin.functions.ts", "utf8").split(
      "export async function updatePaymentStatusCore(",
    )[1];
    expect(core).not.toContain("update.provider_ref =");
    expect(readFileSync("src/lib/refund/refund-order.ts", "utf8")).toContain(
      "provider_ref: adapterResult.providerRef || null",
    );
  });

  it("reconciles a receipt-bound succeeded payment whose order write failed", async () => {
    state.payment.status = "succeeded";
    state.payment.provider = "duitnow";
    state.payment.provider_ref = "receipts/owned.png";
    await expect(call("succeeded")).resolves.toEqual({ ok: true });
    expect(state.writes).toBe(0);
    expect(state.orderWrites).toBe(1);
    expect(state.statusPredicate).toBe("status:pending_review");
    expect(state.recordEvent).toHaveBeenCalledWith(
      expect.objectContaining({ event: "payment_success", order_id: "order-1" }),
    );
    expect(state.alertAdmins).toHaveBeenCalledWith(
      expect.objectContaining({ url: "/admin/orders/order-1", alsoEmail: true }),
    );
  });

  it("never resurrects a concurrently cancelled order after payment approval", async () => {
    state.payment.status = "succeeded";
    state.payment.provider = "duitnow";
    state.payment.provider_ref = "receipts/owned.png";
    state.cancelDuringApproval = true;
    await expect(call("succeeded")).rejects.toThrow(/ORDER_STATUS_CONFLICT/);
    expect(state.orderStatus).toBe("cancelled");
    expect(state.statusPredicate).toBe("status:pending_review");
    expect(state.recordEvent).not.toHaveBeenCalled();
  });
});
