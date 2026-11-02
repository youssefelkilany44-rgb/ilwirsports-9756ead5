import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  payment: {
    status: "pending_review",
    provider: "hitpay",
    provider_ref: "provider-id",
    order_id: "order-1" as string | null,
    amount_cents: 8110,
    currency: "MYR",
  },
  writes: 0,
  orderStatus: "pending_review",
  orderWrites: 0,
  orderUpdates: [] as Array<Record<string, unknown>>,
  orderWriteErrors: [] as Array<{ code: string; message: string } | null>,
  statusPredicate: "",
  cancelDuringApproval: false,
  recordEvent: vi.fn(),
  alertAdmins: vi.fn().mockResolvedValue({ delivered: true }),
  role: "admin",
  allowWrites: false,
  losePaymentCas: false,
  paymentUpdate: null as Record<string, unknown> | null,
  paymentPredicates: [] as Array<[string, unknown]>,
  fulfil: vi.fn(async () => ({})),
  checkCodes: vi.fn(async () => {}),
  audit: vi.fn(async () => {}),
  userId: null as string | null,
  notify: vi.fn(async () => false),
}));

vi.mock("@/lib/store-events.server", () => ({ recordStoreEvent: state.recordEvent }));
vi.mock("@/lib/notify-admins.server", () => ({ notifyAdmins: state.alertAdmins }));
vi.mock("@/lib/order-paid-fulfilment.server", () => ({ fulfilOrderCompetitionEntitlement: state.fulfil, checkAwaitingLicenseCodesAlert: state.checkCodes }));
vi.mock("@/lib/payment-audit.server", () => ({ logPaymentAudit: state.audit }));
vi.mock("@/lib/notify-best-effort", () => ({ notifyCustomerBestEffort: state.notify }));
vi.mock("@/lib/notify.server", () => ({ notifyUsers: vi.fn(async () => {}) }));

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
          update: (values: Record<string, unknown>) => {
            state.writes++;
            if (!state.allowWrites) throw new Error("unauthorized money write");
            state.paymentUpdate = values;
            const chain = {
              eq: (column: string, value: unknown) => { state.paymentPredicates.push([column, value]); return chain; },
              select: () => chain,
              maybeSingle: async () => ({ data: state.losePaymentCas ? null : { ...state.payment, user_id: state.userId }, error: null }),
            };
            return chain;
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
          update: (values: Record<string, unknown>) => ({
            eq: (column: string, value: string) => {
              if (column !== "id" || value !== "order-1") throw new Error("order id not bound");
              return {
                eq: (statusColumn: string, status: string) => {
                  state.statusPredicate = `${statusColumn}:${status}`;
                  return {
                    select: () => ({
                      maybeSingle: async () => {
                        state.orderWrites++;
                        state.orderUpdates.push(values);
                        const writeError = state.orderWriteErrors.shift();
                        if (writeError) return { data: null, error: writeError };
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

import { updatePaymentStatusCore } from "@/lib/admin-payment-status.server";

describe("admin payment endpoint authority", () => {
  beforeEach(() => {
    state.writes = 0;
    state.orderStatus = "pending_review";
    state.orderWrites = 0;
    state.orderUpdates = [];
    state.orderWriteErrors = [];
    state.statusPredicate = "";
    state.cancelDuringApproval = false;
    state.recordEvent.mockClear();
    state.alertAdmins.mockClear();
    state.role = "admin";
    state.allowWrites = false;
    state.losePaymentCas = false;
    state.paymentUpdate = null;
    state.paymentPredicates = [];
    state.fulfil.mockReset().mockResolvedValue({});
    state.checkCodes.mockClear();
    state.audit.mockClear();
    state.userId = null;
    state.notify.mockClear();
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

  it("keeps the original receipt reference when a verified refund supplies a different reference", async () => {
    state.payment.status = "succeeded";
    state.payment.order_id = null;
    state.allowWrites = true;
    await expect(updatePaymentStatusCore(
      { id: "payment-1", status: "refunded", provider_ref: "refund-ref" },
      { userId: "staff-1", supabase: {}, providerRefundVerified: true },
    )).resolves.toEqual({ ok: true });
    expect(state.paymentUpdate).toEqual({ status: "refunded" });
    expect(state.paymentPredicates).toContainEqual(["status", "succeeded"]);
    expect(state.audit).toHaveBeenCalledWith(expect.objectContaining({ actor_id: "staff-1", previous_status: "succeeded", new_status: "refunded" }));
  });

  it("rejects a lost payment compare-and-set without running side effects", async () => {
    state.allowWrites = true;
    state.losePaymentCas = true;
    await expect(call("failed")).rejects.toThrow(/changed by someone else/i);
    expect(state.paymentPredicates).toContainEqual(["status", "pending_review"]);
    expect(state.audit).not.toHaveBeenCalled();
    expect(state.orderWrites).toBe(0);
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
    expect(state.fulfil).toHaveBeenCalledWith("order-1", null, null, "staff-1");
    expect(state.checkCodes).toHaveBeenCalledWith("order-1");
  });

  it("approves a matching receipt, records the revenue event and survives a notification failure", async () => {
    state.payment.provider = "duitnow";
    state.payment.provider_ref = "receipts/owned.png";
    state.allowWrites = true;
    state.userId = "buyer-1";
    await expect(call("succeeded")).resolves.toEqual({ ok: true });
    expect(state.paymentPredicates).toContainEqual(["status", "pending_review"]);
    expect(state.orderUpdates).toEqual([expect.objectContaining({ status: "paid", paid_at: expect.any(String) })]);
    expect(state.recordEvent).toHaveBeenCalledWith(expect.objectContaining({
      event: "payment_success", event_id: "order-1", order_id: "order-1", amount_cents: 8110, currency: "MYR",
    }));
    expect(state.alertAdmins).toHaveBeenCalledWith(expect.objectContaining({ alsoEmail: true }));
    expect(state.notify).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ userId: "buyer-1", type: "payment_update" }));
  });

  it("retries the order CAS without paid_at when that column is unavailable", async () => {
    state.payment.status = "succeeded";
    state.payment.provider = "duitnow";
    state.payment.provider_ref = "receipts/owned.png";
    state.orderWriteErrors = [{ code: "42703", message: "column missing" }, null];
    await expect(call("succeeded")).resolves.toEqual({ ok: true });
    expect(state.orderUpdates).toEqual([
      expect.objectContaining({ status: "paid", paid_at: expect.any(String) }),
      { status: "paid" },
    ]);
    expect(state.statusPredicate).toBe("status:pending_review");
  });

  it("retries fulfilment for an already-paid order only after checking the receipt and amount", async () => {
    state.payment.status = "succeeded";
    state.payment.provider = "duitnow";
    state.payment.provider_ref = "receipts/owned.png";
    state.orderStatus = "paid";
    await expect(call("succeeded")).resolves.toEqual({ ok: true });
    expect(state.fulfil).toHaveBeenCalledWith("order-1", null, "payment-1", "staff-1");
    state.fulfil.mockClear();
    state.payment.amount_cents = 1;
    await expect(call("succeeded")).rejects.toThrow(/Receipt and payment\/order/);
    expect(state.fulfil).not.toHaveBeenCalled();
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
