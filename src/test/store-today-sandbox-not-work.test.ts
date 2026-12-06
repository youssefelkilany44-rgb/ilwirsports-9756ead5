import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { summariseStoreToday } from "@/lib/store-today";

const now = new Date("2026-12-06T02:00:00Z");
const old = "2026-10-01T02:00:00Z";
const row = (id: string, payment_mode: string, status = "paid") => ({
  id, status, total_cents: 1000, currency: "MYR", created_at: old, paid_at: old, updated_at: old, payment_mode,
});

describe("Store Today ignores sandbox orders as work", () => {
  it("sandbox paid orders are not 'to dispatch' or 'late'", () => {
    const s = summariseStoreToday([row("a", "sandbox"), row("b", "sandbox"), row("c", "live")], now);
    expect(s.awaitingDispatch).toBe(1);
    expect(s.late).toBe(1);
    expect(s.sandboxOrders).toBe(2);
  });
  it("sandbox pending/failed/refund rows are not counted either", () => {
    const s = summariseStoreToday([row("a", "sandbox", "pending"), row("b", "sandbox", "failed"), row("c", "sandbox", "refund_requested")], now);
    expect([s.pendingPayment, s.failedPayments, s.refundRequests, s.sandboxOrders]).toEqual([0, 0, 0, 3]);
  });
  it("manual review queue filters sandbox orders out", () => {
    const src = readFileSync("src/lib/payments-flow.functions.ts", "utf8");
    expect(src).toContain('p.orders?.payment_mode !== "sandbox"');
  });
});
