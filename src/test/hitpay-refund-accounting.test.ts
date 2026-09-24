import { describe, expect, it } from "vitest";
import { advanceHitpayRefundSnapshot } from "@/lib/refund/hitpay-snapshot.server";
import { hitpayDedupeEventType, recordHitpayWebhookEvent } from "@/lib/hitpay-idempotency.server";

function refundHarness() {
  const ledger: number[] = [];
  const snapshots = new Set<number>();
  let orderStatus = "paid";
  let paymentStatus = "succeeded";
  let reversals = 0;
  let restocks = 0;
  const io = {
    readSettledCents: async () => ledger.reduce((sum, n) => sum + n, 0),
    appendDelta: async (delta: number, cumulative: number) => {
      if (snapshots.has(cumulative)) return "duplicate" as const;
      snapshots.add(cumulative);
      ledger.push(delta);
      return "inserted" as const;
    },
    settleFull: async () => {
      orderStatus = "refunded";
      paymentStatus = "refunded";
      // The production reversal RPC has an idempotent order key.
      reversals = 1;
    },
  };
  const deliver = (status: string, refundedAmount?: string, currency = "MYR", amount = "100.00") =>
    advanceHitpayRefundSnapshot({ status, refundedAmount, amount, currency,
      capturedCents: 10000, capturedCurrency: "MYR" }, io);
  return { deliver, get ledger() { return ledger; },
    get orderStatus() { return orderStatus; }, get paymentStatus() { return paymentStatus; },
    get reversals() { return reversals; }, get restocks() { return restocks; } };
}

describe("HitPay cumulative charge.updated snapshots", () => {
  it("applies only the new delta: 20, replay 20, 50, then 100", async () => {
    const state = refundHarness();
    expect(await state.deliver("partially_refunded", "20.00")).toMatchObject({ kind: "partial", deltaCents: 2000 });
    expect(state.ledger).toEqual([2000]);
    expect(await state.deliver("partially_refunded", "20.00")).toEqual({ kind: "duplicate" });
    expect(await state.deliver("partially_refunded", "50.00")).toMatchObject({ kind: "partial", deltaCents: 3000 });
    expect(state.ledger).toEqual([2000, 3000]);
    expect(state.orderStatus).toBe("paid");
    expect(state.paymentStatus).toBe("succeeded"); // DB enum has no partially_refunded
    expect(state.reversals).toBe(0);
    expect(state.restocks).toBe(0);
    expect(await state.deliver("refunded", "100.00")).toMatchObject({ kind: "full", deltaCents: 5000 });
    expect(state.ledger).toEqual([2000, 3000, 5000]);
    expect(state.orderStatus).toBe("refunded");
    expect(state.paymentStatus).toBe("refunded");
    expect(state.reversals).toBe(1);
    expect(await state.deliver("refunded", "100.00")).toEqual({ kind: "duplicate" });
    expect(state.ledger).toEqual([2000, 3000, 5000]);
    expect(state.reversals).toBe(1);
  });

  it("parks stale and invalid evidence without mutation", async () => {
    const state = refundHarness();
    await state.deliver("partially_refunded", "50.00");
    expect(await state.deliver("partially_refunded", "20.00")).toEqual({ kind: "stale" });
    for (const decision of [
      await state.deliver("refunded"),
      await state.deliver("refunded", "101.00"),
      await state.deliver("refunded", "100.00", "SGD"),
      await state.deliver("refunded", "100.00", ""),
      await state.deliver("refunded", "100.00", "MYR", "99.00"),
      await state.deliver("refunded", "50.00"),
    ]) expect(decision.kind).toBe("reconcile");
    expect(state.ledger).toEqual([5000]);
    expect(state.orderStatus).toBe("paid");
    expect(state.reversals).toBe(0);
  });

  it("does not report settlement when the ledger write fails", async () => {
    const state = refundHarness();
    const io = {
      readSettledCents: async () => 0,
      appendDelta: async () => { throw new Error("ledger unavailable"); },
      settleFull: async () => { throw new Error("must not settle"); },
    };
    await expect(advanceHitpayRefundSnapshot({ status: "refunded", amount: "100.00",
      refundedAmount: "100.00", currency: "MYR", capturedCents: 10000,
      capturedCurrency: "MYR" }, io as any)).rejects.toThrow("ledger unavailable");
    expect(state.reversals).toBe(0);
  });

  it("retries full settlement after ledger commit if side effects failed", async () => {
    let settled = 0;
    const input = { status: "refunded", amount: "100.00", refundedAmount: "100.00",
      currency: "MYR", capturedCents: 10000, capturedCurrency: "MYR" };
    const io = { readSettledCents: async () => 10000,
      appendDelta: async () => { throw new Error("duplicate should not insert"); },
      settleFull: async () => { settled++; } };
    expect(await advanceHitpayRefundSnapshot(input, io as any)).toEqual({ kind: "duplicate" });
    expect(settled).toBe(1);
  });
});

describe("durable webhook delivery identity", () => {
  it("distinguishes sequential snapshots and preserves completed-payment dedupe", async () => {
    const keys = new Set<string>();
    const admin = { from: () => ({ insert: async (row: Record<string, unknown>) => {
      const key = `${row.payment_request_id}:${row.event_type}`;
      if (keys.has(key)) return { error: { code: "23505" } };
      keys.add(key);
      return { error: null };
    } }) };
    const claim = async (status: string, cumulative?: string) =>
      recordHitpayWebhookEvent(admin, { paymentRequestId: "same-charge",
        eventType: hitpayDedupeEventType(status, cumulative)!, payload: {} });
    expect((await claim("partially_refunded", "20.00")).duplicate).toBe(false);
    expect((await claim("partially_refunded", "20.00")).duplicate).toBe(true);
    expect((await claim("partially_refunded", "50.00")).duplicate).toBe(false);
    expect((await claim("refunded", "100.00")).duplicate).toBe(false);
    expect((await claim("refunded", "100.00")).duplicate).toBe(true);
    expect((await claim("completed")).duplicate).toBe(false);
    expect((await claim("completed")).duplicate).toBe(true);
  });
});
