import { describe, expect, it } from "vitest";
import { reconcileStoreMerchandiseSnapshot, type MoneyRow } from "@/lib/store-sales-snapshot-reconcile";

function live(over: Partial<MoneyRow> = {}): MoneyRow {
  const id = over.id ?? "order-1";
  return {
    id,
    status: "paid",
    created_at: "2026-11-23T03:00:00Z",
    payment_mode: "live",
    total_cents: 2500,
    subtotal_cents: 2000,
    shipping_cents: 500,
    currency: "MYR",
    order_items: [{ product_title: "Jersey", quantity: 1, unit_price_cents: 2000 }],
    order_item_count: 1,
    entitlement_count: 0,
    payment_rows: [{
      id: "payment-1", order_id: id, status: "succeeded", amount_cents: 2500,
      currency: "MYR", provider: "hitpay", provider_ref: "hp_fixture", provider_ref_global_count:1,
      created_at: "2026-11-23T03:01:00Z",
    }],
    payment_count: 1,
    refund_rows: [],
    refund_count: 0,
    refund_cross_order_conflict:false,
    ...over,
  };
}
const recon = (...rows: MoneyRow[]) => reconcileStoreMerchandiseSnapshot(rows);
const bad = (r: ReturnType<typeof recon>, code: string) => {
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.code).toBe(code);
};

describe("Spec037 Agent1 captured/discount/shipping/refund authority", () => {
  it("matches live provider payment to final order total (shipping included, discount order value already authoritative)", () => {
    const r = recon(live());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.rows[0]).toMatchObject({ gross_cents:2500, refund_cents:0, net_revenue_cents:2500 });
      expect(r.money_basis).toBe("captured_payment_ledger_confirmed_refunds_not_bank_payout");
    }
  });
  it("refuses a paid order with only pending or missing payment", () => {
    bad(recon(live({ payment_rows:[], payment_count:0 })), "report_capture_unverified");
    const pending = live();
    pending.payment_rows[0].status = "pending";
    bad(recon(pending), "report_capture_unverified");
  });
  it("refuses duplicate captures, amount mismatch, currency mismatch and missing provider reference", () => {
    const duplicate = live();
    duplicate.payment_rows.push({ ...duplicate.payment_rows[0], id:"payment-2" });
    duplicate.payment_count = 2;
    bad(recon(duplicate), "report_capture_unverified");

    const wrongAmount = live();
    wrongAmount.payment_rows[0].amount_cents = 2200;
    bad(recon(wrongAmount), "report_capture_unverified");

    const wrongCurrency = live();
    wrongCurrency.payment_rows[0].currency = "SGD";
    bad(recon(wrongCurrency), "report_capture_unverified");

    const noProviderRef = live();
    noProviderRef.payment_rows[0].provider_ref = "";
    bad(recon(noProviderRef), "report_capture_unverified");
  });
  it("never treats legacy NULL/unknown or sandbox/free as live captured money", () => {
    const r = recon(
      live({ id:"sandbox", payment_mode:"sandbox" }),
      live({ id:"free", payment_mode:"free" }),
      live({ id:"legacy", payment_mode:null, payment_rows:[], payment_count:0 }),
      live({ id:"future", payment_mode:"unclassified", payment_rows:[], payment_count:0 }),
    );
    for (const payment_mode of ["SANDBOX", "FREE", "LIVE", " live "]) {
      bad(recon(live({ payment_mode })), "report_capture_unverified");
    }
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.rows).toHaveLength(0);
      expect(r.excluded_unclassified_orders).toBe(2);
    }
  });
  it("excludes entitlement-only orders and fails closed on unallocated captured mixed merchandise", () => {
    const e = live({ id:"flex", entitlement_count:1, order_items:[], order_item_count:0 });
    const r = recon(e);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.rows).toHaveLength(0);
      expect(r.excluded_entitlement_orders).toBe(1);
    }
    const mixed = live({ id:"mixed", entitlement_count:1 });
    bad(recon(mixed), "report_classification_unavailable");
  });
  it("reduces NET only by provider-confirmed partial refunds, not pending or failed refunds", () => {
    const partial = live();
    partial.refund_rows = [{ id:"refund-part", order_id:partial.id, status:"refunded", amount_cents:500, provider_ref:"rf_fixture",provider_ref_global_count:1,payment_id:"payment-1",rail_id:"hitpay-online" }];
    partial.refund_count = 1;
    const r = recon(partial);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.rows[0]).toMatchObject({ gross_cents:2500, refund_cents:500, net_revenue_cents:2000 });

    const processing = live();
    processing.refund_rows = [{ id:"refund-pending", order_id:processing.id, status:"processing", amount_cents:500, provider_ref:null,provider_ref_global_count:0 }];
    processing.refund_count = 1;
    const p = recon(processing);
    expect(p.ok).toBe(true);
    if (p.ok) expect(p.rows[0]).toMatchObject({ refund_cents:0, net_revenue_cents:2500 });
  });
  it("includes full refunded capture in gross but makes NET exactly zero", () => {
    const o = live({ status:"refunded" });
    o.payment_rows[0].status = "refunded";
    o.refund_rows = [{ id:"refund-full", order_id:o.id, status:"refunded", amount_cents:2500, provider_ref:"rf_fixture",provider_ref_global_count:1,payment_id:"payment-1",rail_id:"hitpay-online" }];
    o.refund_count = 1;
    const r = recon(o);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.rows[0]).toMatchObject({ gross_cents:2500, refund_cents:2500, net_revenue_cents:0 });
  });
  it("fails closed on unknown/unverified refunds, over-refunds or refunded without settled evidence", () => {
    const unverified = live();
    unverified.refund_rows = [{ id:"r1", order_id:unverified.id, status:"UNVERIFIED", amount_cents:500, provider_ref:null,provider_ref_global_count:0 }];
    unverified.refund_count = 1;
    bad(recon(unverified), "report_capture_unverified");

    const exceeded = live();
    exceeded.refund_rows = [{ id:"r1", order_id:exceeded.id, status:"refunded", amount_cents:3000, provider_ref:"rf",provider_ref_global_count:1,payment_id:"payment-1",rail_id:"hitpay-online" }];
    exceeded.refund_count = 1;
    bad(recon(exceeded), "report_capture_unverified");

    const refundedWithoutLedger = live({status:"refunded"});
    bad(recon(refundedWithoutLedger), "report_capture_unverified");
  });
  it("fails closed for a paid-status receipt with unknown payment mode", () => {
    bad(recon(live({ payment_mode:null })), "report_capture_unverified");
    bad(recon(live({ payment_mode:"legacy" })), "report_capture_unverified");
  });
  it("holds captured money in pending or cancelled orders for reconciliation", () => {
    bad(recon(live({status:"pending"})), "report_capture_unverified");
    bad(recon(live({status:"cancelled"})), "report_capture_unverified");
    const empty = live({status:"pending",payment_rows:[],payment_count:0});
    const r = recon(empty);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.excluded_unpaid_orders).toBe(1);
  });
  it("requires a supported provider; a manually uploaded receipt alone is not bank capture", () => {
    const manual = live();
    manual.payment_rows[0].provider = "whatsapp";
    bad(recon(manual), "report_capture_unverified");
    const unknown = live();
    unknown.payment_rows[0].provider = "merchant_unverified";
    bad(recon(unknown), "report_capture_unverified");
  });
  it("refuses duplicate provider refs across orders within one statement cohort", () => {
    const first = live();
    const second = live({id:"order-2"});
    // Payment row is correctly bound but references the same external capture.
    bad(recon(first,second), "report_capture_unverified");
  });
  it("refuses invalid/duplicate confirmed refunds and impossible amounts", () => {
    const badAmount = live();
    badAmount.refund_rows = [{id:"r1",order_id:badAmount.id,status:"refunded",amount_cents:-5,provider_ref:"rf_1",provider_ref_global_count:1,payment_id:"payment-1",rail_id:"hitpay-online"}];
    badAmount.refund_count = 1;
    bad(recon(badAmount), "report_incomplete");
    const dupRef = live();
    dupRef.refund_rows = [
      {id:"r1",order_id:dupRef.id,status:"refunded",amount_cents:100,provider_ref:"rf_1",provider_ref_global_count:1,payment_id:"payment-1",rail_id:"hitpay-online"},
      {id:"r2",order_id:dupRef.id,status:"refunded",amount_cents:100,provider_ref:"rf_1",provider_ref_global_count:1,payment_id:"payment-1",rail_id:"hitpay-online"},
    ];
    dupRef.refund_count = 2;
    bad(recon(dupRef), "report_capture_unverified");
  });
  it("protects currency/date/null-item and overflow from becoming reported sales", () => {
    const weirdCurrency = live({currency: null as any});
    bad(recon(weirdCurrency), "report_classification_unavailable");
    const unsupported = live({currency:"INR"});
    bad(recon(unsupported), "report_classification_unavailable");
    const badDate = live({created_at:"invalid"});
    bad(recon(badDate), "report_classification_unavailable");
    const nullItem = live({order_items:[null as any]});
    bad(recon(nullItem), "report_classification_unavailable");
    const overflow = live({order_items:[{product_title:"Large",quantity:Number.MAX_SAFE_INTEGER,unit_price_cents:3}]});
    bad(recon(overflow), "report_classification_unavailable");
  });
  it("refuses provider capture/refund references duplicated OUTSIDE this report cohort", () => {
    const capture = live();
    capture.payment_rows[0].provider_ref_global_count = 2;
    bad(recon(capture), "report_capture_unverified");
    const refund = live();
    refund.refund_rows = [{
      id:"refund-one",order_id:refund.id,status:"refunded",amount_cents:100,
      provider_ref:"rf_global",provider_ref_global_count:2,
    }];
    refund.refund_count = 1;
    bad(recon(refund), "report_capture_unverified");
  });

  it("rejects contradictory fully-refunded lifecycle states", () => {
    const paymentOnly = live();
    paymentOnly.payment_rows[0].status = "refunded";
    bad(recon(paymentOnly), "report_capture_unverified");

    const orderOnly = live({status:"refunded"});
    orderOnly.refund_rows = [{
      id:"refund-one",order_id:orderOnly.id,status:"refunded",amount_cents:2500,
      provider_ref:"rf_order_only",provider_ref_global_count:1,payment_id:"payment-1",rail_id:"hitpay-online",
    }];
    orderOnly.refund_count = 1;
    bad(recon(orderOnly), "report_capture_unverified");

    const partialRefunded = live({status:"refunded"});
    partialRefunded.payment_rows[0].status = "refunded";
    partialRefunded.refund_rows = [{
      id:"refund-one",order_id:partialRefunded.id,status:"refunded",amount_cents:500,
      provider_ref:"rf_partial",provider_ref_global_count:1,payment_id:"payment-1",rail_id:"hitpay-online",
    }];
    partialRefunded.refund_count = 1;
    bad(recon(partialRefunded), "report_capture_unverified");

    const fullyRefundedButPaid = live();
    fullyRefundedButPaid.refund_rows = [{
      id:"refund-one",order_id:fullyRefundedButPaid.id,status:"refunded",amount_cents:2500,
      provider_ref:"rf_full",provider_ref_global_count:1,payment_id:"payment-1",rail_id:"hitpay-online",
    }];
    fullyRefundedButPaid.refund_count = 1;
    bad(recon(fullyRefundedButPaid), "report_capture_unverified");
  });

  it("rejects a confirmed refund against an unpaid/closed order even if no capture was recorded", () => {
    const cancelled = live({status:"cancelled",payment_rows:[],payment_count:0});
    cancelled.refund_rows = [{
      id:"refund-unexplained",order_id:cancelled.id,status:"refunded",amount_cents:500,
      provider_ref:"rf_orphan",provider_ref_global_count:1,payment_id:"payment-1",rail_id:"hitpay-online",
    }];
    cancelled.refund_count = 1;
    bad(recon(cancelled), "report_capture_unverified");
  });

  it("rejects a confirmed refund bound to another payment or another rail", () => {
    const wrongPayment = live();
    wrongPayment.refund_rows = [{
      id:"rf-wrong-payment",order_id:wrongPayment.id,status:"refunded",amount_cents:100,
      provider_ref:"rf_wrong_payment",provider_ref_global_count:1,
      payment_id:"unrelated-capture",rail_id:"hitpay-online",
    }];
    wrongPayment.refund_count=1;
    bad(recon(wrongPayment), "report_capture_unverified");

    const wrongRail=live();
    wrongRail.refund_rows=[{
      id:"rf-wrong-rail",order_id:wrongRail.id,status:"refunded",amount_cents:100,
      provider_ref:"rf_wrong_rail",provider_ref_global_count:1,
      payment_id:"payment-1",rail_id:"manual-duitnow",
    }];
    wrongRail.refund_count=1;
    bad(recon(wrongRail), "report_capture_unverified");
  });

  it("refuses unresolved refunds on legacy environment even without a captured payment row", () => {
    const o = live({ payment_mode:null, payment_rows:[], payment_count:0 });
    o.refund_rows=[{
      id:"rf-legacy",order_id:o.id,status:"refunded",amount_cents:100,
      provider_ref:"rf_legacy",provider_ref_global_count:1,
      payment_id:"payment-1",rail_id:"hitpay-online",
    }];
    o.refund_count=1;
    bad(recon(o), "report_capture_unverified");
  });

  it("rejects a refund whose payment belongs to this order but whose refund order_id points elsewhere", () => {
    const sale = live({ refund_cross_order_conflict:true } as any);
    bad(recon(sale), "report_incomplete");
  });

  it("rejects entitlement-only confirmed refunds not linked to a captured payment", () => {
    const entitlement = live({
      id:"entitlement-orphan",entitlement_count:1,order_items:[],order_item_count:0,
    });
    entitlement.refund_rows=[{
      id:"rf-entitlement",order_id:entitlement.id,payment_id:null,
      rail_id:"hitpay-online",status:"refunded",amount_cents:100,
      provider_ref:"rf_entitlement_missing_payment",provider_ref_global_count:1,
    }];
    entitlement.refund_count=1;
    bad(recon(entitlement), "report_capture_unverified");
  });

  it("fails closed on orphan confirmed refunds hidden in mixed merchandise/entitlement orders", () => {
    const mixed = live({id:"mixed-orphan-refund", entitlement_count:1});
    mixed.payment_rows[0].status = "failed";
    mixed.refund_rows = [{
      id:"refund-orphan",order_id:mixed.id,status:"refunded",amount_cents:500,
      provider_ref:"rf_orphan_mixed",provider_ref_global_count:1,
      payment_id:"payment-1",rail_id:"hitpay-online",
    }];
    mixed.refund_count=1;
    bad(recon(mixed), "report_capture_unverified");
  });

  it("refuses duplicated orders or a malformed provider reference without throwing", () => {
    bad(recon(live(),live()), "report_incomplete");
    const malformed = live();
    malformed.payment_rows[0].provider_ref = 42 as any;
    bad(recon(malformed), "report_capture_unverified");
  });
  it("fails closed when a SQL relation is incomplete, clipped or references another order", () => {
    bad(recon(live({ order_item_count:2 })), "report_incomplete");
    bad(recon(live({ payment_count:2 })), "report_incomplete");
    bad(recon(live({ refund_count:2 })), "report_incomplete");
    const wrongBinding = live();
    wrongBinding.payment_rows[0].order_id = "another-order";
    bad(recon(wrongBinding), "report_incomplete");
    const childOver = live();
    childOver.order_item_count = 101;
    bad(recon(childOver), "report_incomplete");
  });
  it("fails closed on impossible merchandise amounts/quantities or missing entitlement classification", () => {
    bad(recon(live({ total_cents:-1 })), "report_classification_unavailable");
    bad(recon(live({ shipping_cents:-1 })), "report_classification_unavailable");
    bad(recon(live({ subtotal_cents:-1 })), "report_classification_unavailable");
    const badQty = live();
    badQty.order_items[0].quantity = 0;
    bad(recon(badQty), "report_classification_unavailable");
    bad(recon(live({ entitlement_count: null as any })), "report_classification_unavailable");
  });
});
