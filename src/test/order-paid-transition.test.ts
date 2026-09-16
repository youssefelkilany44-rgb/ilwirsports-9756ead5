import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  classifyOrderStatusForPaidTransition,
  CLOSED_ORDER_STATUSES,
  FULFILLED_ORDER_STATUSES,
  PAID_ELIGIBLE_ORDER_STATUS,
  paidTransitionStatusPredicate,
  resolvePaidOrderCasMiss,
} from "@/lib/order-paid-transition";

describe("classifyOrderStatusForPaidTransition", () => {
  it("1. pending -> paid winner: only pending may become paid", () => {
    expect(classifyOrderStatusForPaidTransition("pending")).toBe("applied");
    expect(paidTransitionStatusPredicate()).toBe("pending");
    expect(PAID_ELIGIBLE_ORDER_STATUS).toBe("pending");
  });

  it("2. second successful topic after paid is already fulfilled", () => {
    expect(classifyOrderStatusForPaidTransition("paid")).toBe("already_fulfilled");
  });

  it("4. packed/shipped/delivered are not downgraded", () => {
    for (const status of FULFILLED_ORDER_STATUSES) {
      expect(classifyOrderStatusForPaidTransition(status)).toBe("already_fulfilled");
    }
  });

  it("5. cancelled/refunded do not auto-fulfil", () => {
    for (const status of CLOSED_ORDER_STATUSES) {
      expect(classifyOrderStatusForPaidTransition(status)).toBe("closed");
    }
  });

  it("6. unknown status fails closed", () => {
    expect(classifyOrderStatusForPaidTransition(null)).toBe("missing");
    expect(classifyOrderStatusForPaidTransition("")).toBe("missing");
    expect(classifyOrderStatusForPaidTransition("refund_requested")).toBe("conflict");
    expect(classifyOrderStatusForPaidTransition("processing")).toBe("conflict");
  });
});

describe("resolvePaidOrderCasMiss", () => {
  it("3. concurrent loser does not rerun side effects", () => {
    const paid = resolvePaidOrderCasMiss("paid");
    expect(paid.outcome).toBe("already_fulfilled");
    expect(paid.rerunSideEffects).toBe(false);
    expect(paid.acknowledge).toBe(true);
  });

  it("acknowledges packed/shipped/delivered without side effects", () => {
    for (const status of FULFILLED_ORDER_STATUSES) {
      const resolution = resolvePaidOrderCasMiss(status);
      expect(resolution.rerunSideEffects).toBe(false);
      expect(resolution.acknowledge).toBe(true);
      expect(resolution.outcome).toBe("already_fulfilled");
    }
  });

  it("closed CAS miss acknowledges for reconciliation, never fulfils", () => {
    for (const status of CLOSED_ORDER_STATUSES) {
      const resolution = resolvePaidOrderCasMiss(status);
      expect(resolution.outcome).toBe("closed");
      expect(resolution.rerunSideEffects).toBe(false);
      expect(resolution.acknowledge).toBe(true);
    }
  });

  it("unknown or still-pending CAS miss fails closed", () => {
    expect(resolvePaidOrderCasMiss("weird").acknowledge).toBe(false);
    expect(resolvePaidOrderCasMiss("weird").rerunSideEffects).toBe(false);
    expect(resolvePaidOrderCasMiss(null).acknowledge).toBe(false);
    expect(resolvePaidOrderCasMiss("pending").acknowledge).toBe(false);
    expect(resolvePaidOrderCasMiss("pending").outcome).toBe("applied");
  });
});

describe("webhook paid UPDATE contract", () => {
  const webhook = readFileSync("src/routes/api.public.webhooks.hitpay.ts", "utf8");

  it("uses the pending CAS predicate and classifies a zero-row miss", () => {
    expect(webhook).toContain("paidTransitionStatusPredicate");
    expect(webhook).toContain("resolvePaidOrderCasMiss");
    expect(webhook).toContain('.eq("status", paidTransitionStatusPredicate() as "pending")');
  });
});
