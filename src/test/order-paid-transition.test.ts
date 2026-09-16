import { describe, expect, it } from "vitest";
import {
  classifyOrderStatusForPaidTransition,
  CLOSED_ORDER_STATUSES,
  FULFILLED_ORDER_STATUSES,
  PAID_ELIGIBLE_ORDER_STATUS,
  paidTransitionStatusPredicate,
} from "@/lib/order-paid-transition";

describe("classifyOrderStatusForPaidTransition", () => {
  it("only pending may become paid", () => {
    expect(classifyOrderStatusForPaidTransition("pending")).toBe("applied");
    expect(paidTransitionStatusPredicate()).toBe("pending");
    expect(PAID_ELIGIBLE_ORDER_STATUS).toBe("pending");
  });

  it("treats a second success topic against an already-paid order as already fulfilled", () => {
    for (const status of FULFILLED_ORDER_STATUSES) {
      expect(classifyOrderStatusForPaidTransition(status)).toBe("already_fulfilled");
    }
  });

  it("never auto-fulfils a closed order", () => {
    for (const status of CLOSED_ORDER_STATUSES) {
      expect(classifyOrderStatusForPaidTransition(status)).toBe("closed");
    }
  });

  it("refuses unknown or blank statuses rather than guessing", () => {
    expect(classifyOrderStatusForPaidTransition(null)).toBe("missing");
    expect(classifyOrderStatusForPaidTransition("")).toBe("missing");
    expect(classifyOrderStatusForPaidTransition("refund_requested")).toBe("conflict");
  });
});
