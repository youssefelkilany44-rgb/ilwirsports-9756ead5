/**
 * Lane A — TODAY "due soon" count.
 *
 * The strip already shows "to dispatch" and "late". An order 40 hours into
 * its 48-hour SLA is neither, and it is exactly the order the morning shift
 * should see. Additive field on the existing summary; the lateness rule is
 * still the shared fulfilment-urgency helper, not a second opinion.
 */
import { describe, it, expect } from "vitest";
import { summariseStoreToday } from "@/lib/store-today";

// 2026-09-07 14:00 Kuala Lumpur = 06:00 UTC.
const NOW = new Date("2026-09-07T06:00:00Z");
const paidOrder = (paidAt: string, id = "o1") => ({
  id,
  status: "paid" as const,
  total_cents: 7900,
  currency: "MYR",
  created_at: paidAt,
  paid_at: paidAt,
});

describe("due soon on TODAY", () => {
  it("counts orders inside the warning window but not past the deadline", () => {
    // 40h elapsed of a 48h SLA → 8h remaining → due_soon.
    const summary = summariseStoreToday(
      [paidOrder("2026-09-05T14:00:00Z")],
      NOW,
    );
    expect(summary.awaitingDispatch).toBe(1);
    expect(summary.dueSoon).toBe(1);
    expect(summary.late).toBe(0);
  });

  it("does not double-count late orders as due soon (negative control)", () => {
    // 60h elapsed → late, not due soon.
    const summary = summariseStoreToday(
      [paidOrder("2026-09-04T18:00:00Z")],
      NOW,
    );
    expect(summary.late).toBe(1);
    expect(summary.dueSoon).toBe(0);
  });

  it("leaves fresh orders out of both urgency counts", () => {
    const summary = summariseStoreToday(
      [paidOrder("2026-09-07T02:00:00Z")],
      NOW,
    );
    expect(summary.awaitingDispatch).toBe(1);
    expect(summary.dueSoon).toBe(0);
    expect(summary.late).toBe(0);
  });
});
