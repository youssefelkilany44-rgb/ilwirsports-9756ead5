import { describe, expect, it } from "vitest";
import { customerPaymentExplanation, memberSavingsEligibleOrders } from "@/lib/store/customer-order-presentation";
describe("Spec037 A22/A23 customer order payment truth", () => {
  it("distinguishes creation, pending review, abandonment and capture", () => {
    expect(customerPaymentExplanation({status:"pending"})).toMatch(/not payment confirmation/i);
    expect(customerPaymentExplanation({status:"pending_review"})).toMatch(/not yet verified/i);
    expect(customerPaymentExplanation({status:"abandoned"})).toMatch(/does not show a confirmed payment/i);
    expect(customerPaymentExplanation({status:"refunded"})).toMatch(/refunded/i);
    expect(customerPaymentExplanation({status:"paid",payment_mode:"sandbox"})).toMatch(/not a real-money charge/i);
    expect(customerPaymentExplanation({status:"paid",payment_mode:"free"})).toMatch(/no payment was charged/i);
    expect(customerPaymentExplanation({status:"paid",payment_mode:"live"})).toMatch(/marked paid/i);
  });
  it("never counts abandoned, sandbox, free, unknown-rail or cross-currency rows in membership savings", () => {
    const rows = [
      {status:"abandoned",payment_mode:"live",currency:"MYR",member_discount_cents:900},
      {status:"paid",payment_mode:"sandbox",currency:"MYR",member_discount_cents:800},
      {status:"paid",payment_mode:"free",currency:"MYR",member_discount_cents:800},
      {status:"paid",payment_mode:null,currency:"MYR",member_discount_cents:800},
      {status:"paid",payment_mode:"live",currency:"MYR",member_discount_cents:500},
      {status:"delivered",payment_mode:"live",currency:"SGD",member_discount_cents:100},
      {status:"paid",payment_mode:"live",currency:"MYR",member_discount_cents:0},
    ];
    expect(memberSavingsEligibleOrders(rows)).toEqual([rows[4]]);
    expect(memberSavingsEligibleOrders(rows.slice(0,4))).toEqual([]);
  });
});
