import {describe,it,expect} from "vitest";
import {calculateCommerceQuote} from "@/lib/commerce-quote";

const base = (tier: "free" | "elite", qty: number) => calculateCommerceQuote({
  lines:[{
    variant_id:"test-variant",product_id:"test-product",quantity:qty,
    unit_price_cents:7500,currency:"MYR",product_kind:"physical",preorder:false,
    delivery_method:"shipping",
  }],
  membership:{tier,welcome_eligible:false},
  product_rules:[{id:"volume:three",product_ids:["test-product"],min_quantity:3,percent:10}],
  shipping:{region:"MY",rate_cents:0,free_above_cents:null,currency:"MYR"},tax_cents:0
});

describe("Spec036 observed offer stacking: 10% volume and order-level benefits",()=>{
  it("qty2 does not get tier; qty3 free customer saves 10% on MYR225",()=>{
    const before=base("free",2);
    expect(before.merchandise_total_cents).toBe(15000);
    expect(before.product_discounts).toHaveLength(0);
    const quote=base("free",3);
    expect(quote.base_subtotal_cents).toBe(22500);
    expect(quote.product_discounts).toEqual([{rule_id:"volume:three",source:"volume",amount_cents:2250}]);
    expect(quote.eligible_order_subtotal_cents).toBe(20250);
    expect(quote.order_discounts).toHaveLength(0);
    expect(quote.merchandise_total_cents).toBe(20250);
    expect(quote.applied_rule_ids).toContain("volume:three");
  });
  it("elite 10% is applied to post-volume amount, not the original subtotal",()=>{
    const quote=base("elite",3);
    expect(quote.base_subtotal_cents).toBe(22500);
    expect(quote.product_discounts[0].amount_cents).toBe(2250);
    expect(quote.order_discounts).toEqual([{rule_id:"member:elite",source:"member",amount_cents:2025}]);
    expect(quote.merchandise_total_cents).toBe(18225);
    expect(quote.applied_rule_ids).toEqual(["member:elite","volume:three"]);
  });
});