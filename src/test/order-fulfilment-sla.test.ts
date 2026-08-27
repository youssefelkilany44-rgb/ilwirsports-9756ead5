import { describe, it, expect } from "vitest";
import {
  fulfilmentUrgency,
  sortByUrgency,
  lateCount,
  AWAITING_DISPATCH,
  DISPATCH_SLA_HOURS,
} from "@/lib/order-fulfilment-sla";

/**
 * Modelled on Shopee's "Days to Ship": a seller sees a dispatch deadline per
 * order, and missing it penalises the shop and can auto-cancel the order.
 * The ILWIR admin showed ten status tabs and one "2 need action" pill, so an
 * order that had been paid for a week looked exactly like one paid a minute ago.
 */

const NOW = new Date("2026-08-28T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

describe("fulfilmentUrgency", () => {
  it("says nothing about orders that are not waiting on us", () => {
    for (const status of ["pending", "shipped", "delivered", "cancelled", "refunded"]) {
      const u = fulfilmentUrgency({ status, paid_at: hoursAgo(500) }, NOW);
      expect(u.state).toBe("none");
      expect(u.label).toBeNull();
    }
  });

  it("treats paid and packed as awaiting dispatch", () => {
    expect(AWAITING_DISPATCH.has("paid")).toBe(true);
    expect(AWAITING_DISPATCH.has("packed")).toBe(true);
    expect(fulfilmentUrgency({ status: "paid", paid_at: hoursAgo(1) }, NOW).state).toBe("on_time");
  });

  it("is on time well inside the window", () => {
    const u = fulfilmentUrgency({ status: "paid", paid_at: hoursAgo(2) }, NOW);
    expect(u.state).toBe("on_time");
    expect(u.hoursRemaining).toBe(DISPATCH_SLA_HOURS - 2);
  });

  it("warns as the deadline approaches", () => {
    const u = fulfilmentUrgency({ status: "paid", paid_at: hoursAgo(40) }, NOW);
    expect(u.state).toBe("due_soon");
    expect(u.label).toBe("Ship within 8h");
  });

  it("flags an order past the deadline, in hours then days", () => {
    const justLate = fulfilmentUrgency({ status: "paid", paid_at: hoursAgo(53) }, NOW);
    expect(justLate.state).toBe("late");
    expect(justLate.label).toBe("5h late");

    const veryLate = fulfilmentUrgency({ status: "paid", paid_at: hoursAgo(24 * 7) }, NOW);
    expect(veryLate.state).toBe("late");
    expect(veryLate.label).toBe("5d late");
  });

  it("falls back to created_at when there is no paid_at", () => {
    const u = fulfilmentUrgency({ status: "paid", created_at: hoursAgo(60) }, NOW);
    expect(u.state).toBe("late");
  });

  it("does NOT call an order late just because its timestamp is unusable", () => {
    // A missing or malformed date is not evidence of a missed deadline. Marking
    // every legacy row red would make the red mean nothing.
    for (const bad of [null, undefined, "", "not-a-date"]) {
      const u = fulfilmentUrgency({ status: "paid", paid_at: bad as any, created_at: bad as any }, NOW);
      expect(u.state).toBe("on_time");
    }
  });

  it("ranks lateness above due-soon above on-time", () => {
    const late = fulfilmentUrgency({ status: "paid", paid_at: hoursAgo(60) }, NOW).priority;
    const soon = fulfilmentUrgency({ status: "paid", paid_at: hoursAgo(40) }, NOW).priority;
    const fine = fulfilmentUrgency({ status: "paid", paid_at: hoursAgo(1) }, NOW).priority;
    expect(late).toBeGreaterThan(soon);
    expect(soon).toBeGreaterThan(fine);
  });

  it("ranks a more overdue order above a less overdue one", () => {
    const a = fulfilmentUrgency({ status: "paid", paid_at: hoursAgo(200) }, NOW).priority;
    const b = fulfilmentUrgency({ status: "paid", paid_at: hoursAgo(60) }, NOW).priority;
    expect(a).toBeGreaterThan(b);
  });
});

describe("sortByUrgency", () => {
  it("puts the work that is overdue at the top", () => {
    const orders = [
      { id: "fresh", status: "paid", paid_at: hoursAgo(1) },
      { id: "overdue", status: "paid", paid_at: hoursAgo(120) },
      { id: "soon", status: "paid", paid_at: hoursAgo(44) },
      { id: "pending", status: "pending", created_at: hoursAgo(300) },
    ];
    expect(sortByUrgency(orders, NOW).map((o) => o.id)).toEqual([
      "overdue",
      "soon",
      "fresh",
      "pending",
    ]);
  });

  it("is stable for equally urgent orders", () => {
    const orders = [
      { id: "a", status: "pending", created_at: hoursAgo(5) },
      { id: "b", status: "pending", created_at: hoursAgo(9) },
      { id: "c", status: "pending", created_at: hoursAgo(1) },
    ];
    expect(sortByUrgency(orders, NOW).map((o) => o.id)).toEqual(["a", "b", "c"]);
  });

  it("does not drop or duplicate orders", () => {
    const orders = Array.from({ length: 26 }, (_, i) => ({
      id: String(i),
      status: i % 3 === 0 ? "paid" : "pending",
      paid_at: hoursAgo(i * 5),
    }));
    const sorted = sortByUrgency(orders, NOW);
    expect(sorted).toHaveLength(26);
    expect(new Set(sorted.map((o) => o.id)).size).toBe(26);
  });
});

describe("lateCount", () => {
  it("counts only orders past the dispatch deadline", () => {
    const orders = [
      { status: "paid", paid_at: hoursAgo(100) },
      { status: "packed", paid_at: hoursAgo(80) },
      { status: "paid", paid_at: hoursAgo(2) },
      { status: "pending", created_at: hoursAgo(900) },
      { status: "delivered", paid_at: hoursAgo(900) },
    ];
    expect(lateCount(orders, NOW)).toBe(2);
  });

  it("is zero for an empty list", () => {
    expect(lateCount([], NOW)).toBe(0);
  });
});
