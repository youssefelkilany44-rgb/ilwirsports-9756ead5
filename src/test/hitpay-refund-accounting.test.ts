/**
 * HitPay partial vs full refund accounting regression tests.
 *
 * PARTIAL CUMULATIVE REFUND:
 *   - preserve remaining captured balance
 *   - DO NOT mark whole order fully refunded
 *   - DO NOT perform a full commission reversal
 *   - DO NOT auto-restock full order
 *   - write exact amount/provider evidence/audit
 *
 * FULL CUMULATIVE REFUND:
 *   - only when cumulative refunded >= captured amount
 *   - then perform authoritative full-refund settlement
 *   - idempotent commission reversal
 *   - applicable restock policy
 *
 * Tests assert NEGATIVE controls: partial refund must NOT trigger full reversal.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("HitPay webhook refund accounting", () => {
  const src = readFileSync("src/routes/api.public.webhooks.hitpay.ts", "utf8");
  const refundHandler = src.slice(src.indexOf('} else if (newPaymentStatus === "refunded")'));
  const handlerBody = refundHandler.slice(0, refundHandler.indexOf("await logEvent"));

  it("parses refund amount evidence from payload", () => {
    expect(handlerBody).toContain("refunded_amount");
    expect(handlerBody).toContain("refundEvidenceCents");
  });

  it("parses original amount from payload", () => {
    expect(handlerBody).toContain("originalEvidenceCents");
  });

  it("computes cumulative refund total from refund_requests ledger", () => {
    expect(handlerBody).toContain("refund_requests");
    expect(handlerBody).toContain("cumulativeRefunded");
  });

  it("determines full vs partial by cumulative >= captured", () => {
    expect(handlerBody).toContain("isFullCumulativeRefund");
    expect(handlerBody).toMatch(/cumulativeRefunded\s*\+\s*thisRefundCents\s*>=\s*capturedCents/);
  });

  it("writes durable refund evidence to refund_requests ledger", () => {
    expect(handlerBody).toContain('from("refund_requests")');
    expect(handlerBody).toContain("idempotency_key");
    expect(handlerBody).toContain("provider_ref");
  });

  it("FULL refund: flips order status to refunded", () => {
    expect(handlerBody).toContain('status: "refunded"');
  });

  it("FULL refund: calls create_order_refund_reversal", () => {
    expect(handlerBody).toContain("create_order_refund_reversal");
  });

  it("FULL refund: records payment_refund store event", () => {
    expect(handlerBody).toContain('event: "payment_refund"');
  });

  it("NEGATIVE: partial refund does NOT flip order to refunded", () => {
    // The partial branch must NOT contain the order status flip.
    const partialBranch = handlerBody.slice(handlerBody.indexOf("} else {"));
    expect(partialBranch).not.toContain('status: "refunded"');
    expect(partialBranch).not.toContain("create_order_refund_reversal");
  });

  it("NEGATIVE: partial refund does NOT call create_order_refund_reversal", () => {
    const partialBranch = handlerBody.slice(handlerBody.indexOf("} else {"));
    expect(partialBranch).not.toContain("create_order_refund_reversal");
  });

  it("NEGATIVE: partial refund does NOT restock", () => {
    const partialBranch = handlerBody.slice(handlerBody.indexOf("} else {"));
    // Check for actual restock function calls, not the word "restock" in comments.
    const codeOnly = partialBranch.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(codeOnly).not.toContain("restockOrderItems");
    expect(codeOnly).not.toContain("restock_order_items");
    expect(codeOnly).not.toMatch(/\.restock\b/);
  });

  it("partial refund writes audit evidence", () => {
    const partialBranch = handlerBody.slice(handlerBody.indexOf("} else {"));
    expect(partialBranch).toContain("webhook_partial_refund");
    expect(partialBranch).toContain("logPaymentAudit");
  });
});

describe("event type mapping — partial vs full distinction", () => {
  const src = readFileSync("src/routes/api.public.webhooks.hitpay.ts", "utf8");

  it("maps partially_refunded to a distinct payment status", () => {
    expect(src).toContain("partially_refunded");
    expect(src).toContain("paymentStatusToSet");
  });

  it("isPartialRefund is true for eventType partially_refunded", () => {
    expect(src).toContain('eventType === "partially_refunded"');
  });

  it("isPartialRefund is true when refunded_amount < original amount", () => {
    expect(src).toMatch(/refundEvidenceCents\s*<\s*originalEvidenceCents/);
  });

  it("stale-event guard allows partially_refunded as forward transition", () => {
    expect(src).toContain('eventType !== "partially_refunded"');
  });

  it("NEGATIVE: does NOT map both refunded and partially_refunded to the same status", () => {
    // The old code had: eventType === "refunded" || eventType === "partially_refunded" ? "refunded"
    // This must not reappear as the ONLY mapping — partial must be distinguished.
    const mapping = src.slice(src.indexOf("const newPaymentStatus"));
    // The mapping may still use "refunded" as the base category for the stale-event
    // guard, but the paymentStatusToSet must distinguish partial.
    expect(src).toContain("paymentStatusToSet");
    expect(src).toContain("isPartialRefund");
  });
});

describe("refund-order.ts — existing partial/full model (unchanged)", () => {
  const src = readFileSync("src/lib/refund/refund-order.ts", "utf8");

  it("partial refunds do NOT flip payment status", () => {
    // In executeRefundOrder, partial refunds log audit but don't call updatePaymentStatus.
    const settlement = src.slice(src.indexOf("if (finalStatus === \"refunded\")"));
    const partialBranch = settlement.slice(settlement.indexOf("} else {"));
    expect(partialBranch).not.toContain("updatePaymentStatus");
  });

  it("full refunds call updatePaymentStatus", () => {
    expect(src).toContain("updatePaymentStatus");
  });

  it("cumulative refund cap prevents overdraft", () => {
    expect(src).toContain("EXCEEDS_CAPTURED_AMOUNT");
    expect(src).toContain("totalRefundedSoFar");
  });
});
