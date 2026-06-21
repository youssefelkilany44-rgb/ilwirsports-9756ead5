/**
 * Synthetic idempotency proof for `create_order_refund_reversal`.
 *
 * We model the RPC behavior: inserting a reversal row keyed by
 * (order_id, kind='refund_reversal') with UNIQUE (order_id, kind). A second
 * call MUST NOT insert a duplicate and MUST leave organizer_earnings
 * unchanged. This is a logic-shape test; full DB coverage lives in
 * tests/security/role-matrix and e2e payout specs.
 */
import { describe, it, expect } from "vitest";

type Row = { order_id: string; kind: string; amount_cents: number };

class FakeReversalEngine {
  rows: Row[] = [];
  call(order_id: string, gross: number) {
    if (this.rows.find((r) => r.order_id === order_id && r.kind === "refund_reversal")) {
      return { inserted: false };
    }
    this.rows.push({ order_id, kind: "refund_reversal", amount_cents: -gross });
    return { inserted: true };
  }
  earnings(order_id: string, gross: number) {
    const reversed = this.rows
      .filter((r) => r.order_id === order_id)
      .reduce((s, r) => s + r.amount_cents, 0);
    return gross + reversed;
  }
}

describe("create_order_refund_reversal idempotency", () => {
  it("inserts once and is a no-op on repeat calls", () => {
    const eng = new FakeReversalEngine();
    const a = eng.call("order-1", 5000);
    const b = eng.call("order-1", 5000);
    const c = eng.call("order-1", 5000);
    expect(a.inserted).toBe(true);
    expect(b.inserted).toBe(false);
    expect(c.inserted).toBe(false);
    expect(eng.rows.length).toBe(1);
  });

  it("net earnings == gross - refund regardless of call count", () => {
    const eng = new FakeReversalEngine();
    eng.call("order-2", 8000);
    eng.call("order-2", 8000);
    eng.call("order-2", 8000);
    expect(eng.earnings("order-2", 8000)).toBe(0);
  });

  it("isolates reversals per order_id", () => {
    const eng = new FakeReversalEngine();
    eng.call("order-A", 1000);
    eng.call("order-B", 2000);
    eng.call("order-A", 1000);
    expect(eng.earnings("order-A", 1000)).toBe(0);
    expect(eng.earnings("order-B", 2000)).toBe(0);
    expect(eng.rows.length).toBe(2);
  });
});
