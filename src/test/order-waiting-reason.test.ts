import { describe, it, expect } from "vitest";
import { nextOrderAction, orderWaitingReason, canCancelOrder } from "@/lib/order-status-flow";

/**
 * The admin Orders list showed 23 pending orders whose only control was a red
 * Cancel button. `pending` genuinely has no forward action — it waits on the
 * customer's payment — but nothing on the card said so, which makes the
 * destructive button look like the intended one.
 */
describe("orderWaitingReason", () => {
  it("explains pending, the state with no forward action and a live Cancel button", () => {
    expect(nextOrderAction("pending")).toBeNull();
    expect(canCancelOrder("pending")).toBe(true);
    const reason = orderWaitingReason("pending");
    expect(reason).toBeTruthy();
    expect(reason!.toLowerCase()).toContain("waiting");
  });

  it("stays silent whenever a forward button already explains the state", () => {
    for (const s of ["paid", "packed"]) {
      expect(nextOrderAction(s)).not.toBeNull();
      expect(orderWaitingReason(s)).toBeNull();
    }
  });

  it("sends a receipt pending review to the verified approval path", () => {
    expect(nextOrderAction("pending_review")).toBeNull();
    expect(orderWaitingReason("pending_review")).toMatch(/verify the DuitNow proof/);
  });

  it("explains every terminal state so no card is left blank", () => {
    for (const s of ["delivered", "cancelled", "refunded", "refund_requested"]) {
      expect(orderWaitingReason(s)).toBeTruthy();
    }
  });

  it("covers every status the admin filter can select", () => {
    // Mirrors ORDER_STATUSES in the route: each must yield either a forward
    // action or an explanation, never neither.
    const statuses = [
      "pending",
      "pending_review",
      "paid",
      "packed",
      "shipped",
      "delivered",
      "cancelled",
      "refund_requested",
      "refunded",
      "failed",
      "abandoned",
    ];
    const silent = statuses.filter((s) => !nextOrderAction(s) && !orderWaitingReason(s));
    expect(silent).toEqual([]);
  });

  it("returns null for an unknown or absent status rather than inventing copy", () => {
    expect(orderWaitingReason(null)).toBeNull();
    expect(orderWaitingReason("something_new")).toBeNull();
  });
});
