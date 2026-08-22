import { describe, it, expect } from "vitest";
import { nextOrderAction, canCancelOrder } from "@/lib/order-status-flow";

describe("nextOrderAction", () => {
  it("advances the fulfilment chain one step per status", () => {
    expect(nextOrderAction("pending_review")).toMatchObject({ next: "paid" });
    expect(nextOrderAction("paid")).toMatchObject({ next: "packed" });
    expect(nextOrderAction("shipped")).toMatchObject({ next: "delivered" });
  });

  it("flags the ship transition as needing a tracking number", () => {
    const ship = nextOrderAction("packed");
    expect(ship).toMatchObject({ next: "shipped", needsTracking: true });
  });

  it("only the ship step needs tracking", () => {
    expect(nextOrderAction("paid")?.needsTracking).toBeUndefined();
  });

  it("returns null at terminal / uncontrolled states", () => {
    for (const s of ["delivered", "cancelled", "refunded", "refund_requested", "weird"]) {
      expect(nextOrderAction(s)).toBeNull();
    }
    expect(nextOrderAction(null)).toBeNull();
    expect(nextOrderAction(undefined)).toBeNull();
  });
});

describe("canCancelOrder", () => {
  it("allows cancelling only orders that have not shipped or closed", () => {
    for (const s of ["pending", "pending_review", "paid", "packed"]) {
      expect(canCancelOrder(s)).toBe(true);
    }
  });

  it("blocks cancel once shipped/delivered/refunded/cancelled", () => {
    for (const s of ["shipped", "delivered", "cancelled", "refunded", "refund_requested"]) {
      expect(canCancelOrder(s)).toBe(false);
    }
    expect(canCancelOrder(null)).toBe(false);
  });
});
