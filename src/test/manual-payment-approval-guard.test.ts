import { describe, expect, it } from "vitest";
import { assertManualPaymentApproval } from "@/lib/admin-payment-status.server";

const payment = {
  provider: "duitnow",
  status: "pending_review",
  provider_ref: "receipts/owned.png",
  order_id: "order-1",
  amount_cents: 8110,
  currency: "MYR",
};
const order = { status: "pending_review", total_cents: 8110, currency: "MYR" };

describe("manual DuitNow payment authority", () => {
  it("admits a matching receipt awaiting staff verification", () => {
    expect(() => assertManualPaymentApproval(payment, order)).not.toThrow();
  });

  it.each([
    [{ ...payment, provider: "hitpay" }, order],
    [{ ...payment, provider_ref: null }, order],
    [{ ...payment, status: "failed" }, order],
    [{ ...payment, amount_cents: 8109 }, order],
    [{ ...payment, currency: "USD" }, order],
    [{ ...payment, order_id: null }, order],
    [payment, { ...order, status: "paid" }],
    [payment, null],
  ])("rejects mismatched provider, proof, payment or order state", (p, o) => {
    expect(() => assertManualPaymentApproval(p, o)).toThrow(/receipt.*payment/i);
  });
});
