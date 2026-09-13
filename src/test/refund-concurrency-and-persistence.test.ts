import { describe, it, expect, vi, beforeEach } from "vitest";
import { executeRefundOrder } from "@/lib/refund/refund-order";
import { reconcileRefundState } from "@/lib/refund/reconcile";

/**
 * Packet R1: Refund Concurrency Serialization, Fail-Closed Persistence &
 * Reconciliation (P0).
 *
 * Hermetic suite (no network, no DB, no provider): supabaseAdmin, the rail
 * adapter registry, updatePaymentStatus, and logPaymentAudit are all mocked.
 * The in-memory ledger mimics the refund_requests table across calls,
 * including the atomic claim-then-recheck serialization point.
 */

const ORDER_ID = "550e8400-e29b-41d4-a716-446655440000";
const PAYMENT_ID = "770e8400-e29b-41d4-a716-446655440002";
const TOTAL_CAPTURED = 10_000;

const st = vi.hoisted(() => ({
  ledger: [] as any[],
  paymentsByOrder: {} as Record<string, any>,
  auditRows: [] as any[],
  adapterRefund: vi.fn(),
  updateHandler: vi.fn(),
  failUpdatesWith: null as string | null,
  idSeq: 0,
}));

vi.mock("@/integrations/supabase/client.server", () => {
  class Builder {
    table: string;
    eqs: Array<[string, any]> = [];
    ins: Array<[string, any[]]> = [];
    updatePayload: any = null;
    insertPayload: any = null;
    isInsert = false;
    isUpdate = false;
    constructor(table: string) {
      this.table = table;
    }
    select() {
      return this;
    }
    eq(col: string, val: any) {
      this.eqs.push([col, val]);
      return this;
    }
    in(col: string, vals: any[]) {
      this.ins.push([col, vals]);
      return this;
    }
    order() {
      return this;
    }
    limit() {
      return this;
    }
    insert(payload: any) {
      this.isInsert = true;
      this.insertPayload = payload;
      return this;
    }
    update(payload: any) {
      this.isUpdate = true;
      this.updatePayload = payload;
      return this;
    }
    private matches(row: any) {
      return (
        this.eqs.every(([c, v]) => row[c] === v) &&
        this.ins.every(([c, vs]) => (vs as any[]).includes(row[c]))
      );
    }
    async maybeSingle() {
      if (this.table === "payments") {
        const orderEq = this.eqs.find(([c]) => c === "order_id");
        const payment = orderEq ? st.paymentsByOrder[orderEq[1] as string] ?? null : null;
        return { data: payment, error: null };
      }
      const found = st.ledger.filter((r: any) => this.matches(r))[0] ?? null;
      return { data: found, error: null };
    }
    then(resolve: any, reject: any) {
      try {
        if (this.isInsert) {
          st.idSeq += 1;
          st.ledger.push({ id: `rr-${st.idSeq}`, ...this.insertPayload });
          return Promise.resolve({ data: null, error: null }).then(resolve, reject);
        }
        if (this.isUpdate) {
          if (st.failUpdatesWith) {
            return Promise.resolve({
              data: null,
              error: { message: st.failUpdatesWith },
            }).then(resolve, reject);
          }
          for (const row of st.ledger.filter((r: any) => this.matches(r))) {
            Object.assign(row, this.updatePayload);
          }
          return Promise.resolve({ data: null, error: null }).then(resolve, reject);
        }
        if (this.table === "payments") {
          return this.maybeSingle().then(resolve, reject);
        }
        return Promise.resolve({
          data: st.ledger.filter((r: any) => this.matches(r)),
          error: null,
        }).then(resolve, reject);
      } catch (e) {
        return Promise.reject(e).catch(reject);
      }
    }
  }
  return { supabaseAdmin: { from: (table: string) => new Builder(table) } };
});

vi.mock("@/lib/refund/adapters", () => ({
  getRefundAdapter: () => ({
    railId: "manual-duitnow",
    refund: (...args: any[]) => (st.adapterRefund as any)(...args),
  }),
}));

vi.mock("@/lib/admin.functions", () => ({
  updatePaymentStatus: { handler: (...args: any[]) => (st.updateHandler as any)(...args) },
}));

vi.mock("@/lib/payment-audit.server", () => ({
  logPaymentAudit: async (row: any) => {
    st.auditRows.push(row);
  },
}));

function seedPayment(orderId: string, amountCents = TOTAL_CAPTURED, status = "succeeded") {
  st.paymentsByOrder[orderId] = {
    id: PAYMENT_ID,
    order_id: orderId,
    payment_method: "manual_duitnow",
    amount_cents: amountCents,
    status,
    payment_ref: "BANK-REF-1",
  };
}

function adminContext() {
  return {
    supabase: { rpc: vi.fn().mockResolvedValue({ data: true, error: null }) },
    userId: "admin-uid",
  };
}

function refundedTotal() {
  return st.ledger
    .filter((r: any) => r.status === "refunded")
    .reduce((sum: number, r: any) => sum + (r.amount_cents || 0), 0);
}

beforeEach(() => {
  st.ledger.length = 0;
  st.auditRows.length = 0;
  st.paymentsByOrder = {};
  st.failUpdatesWith = null;
  st.idSeq = 0;
  vi.clearAllMocks();
  seedPayment(ORDER_ID);
  st.adapterRefund.mockImplementation(async (_row: any, amount: number, key: string) => ({
    providerRef: `prov-${key}`,
    amount,
  }));
  st.updateHandler.mockResolvedValue({ ok: true });
});

describe("R1: parallel distinct-key refunds exceeding capture are rejected", () => {
  it("two concurrent 6,000c refunds against 10,000c capture: at least one fails EXCEEDS, provider called at most once, ledger never exceeds cap", async () => {
    const results = await Promise.allSettled([
      executeRefundOrder(
        { orderId: ORDER_ID, amount: 6000, idempotencyKey: "r1-key-a" },
        adminContext(),
      ),
      executeRefundOrder(
        { orderId: ORDER_ID, amount: 6000, idempotencyKey: "r1-key-b" },
        adminContext(),
      ),
    ]);

    const rejected = results.filter((r) => r.status === "rejected") as Array<{
      status: "rejected";
      reason: any;
    }>;
    const fulfilled = results.filter((r) => r.status === "fulfilled") as Array<{
      status: "fulfilled";
      value: any;
    }>;

    // Over-cap parallel attempt must be rejected, never double-applied.
    expect(rejected.length).toBeGreaterThanOrEqual(1);
    expect(rejected.some((r) => String(r.reason?.message ?? r.reason).includes("EXCEEDS_CAPTURED_AMOUNT"))).toBe(
      true,
    );
    // Serialization: at most one provider call, at most one success.
    expect(st.adapterRefund.mock.calls.length).toBeLessThanOrEqual(1);
    expect(fulfilled.length).toBeLessThanOrEqual(1);
    // Ledger truth: settled total never exceeds capture.
    expect(refundedTotal()).toBeLessThanOrEqual(TOTAL_CAPTURED);
    for (const f of fulfilled) {
      expect(f.value.status).toBe("refunded");
      expect(f.value.amount).toBe(6000);
    }
    // No full-settlement side effects from a partial race.
    expect(st.updateHandler).not.toHaveBeenCalled();
  });

  it("sequential partials within cap still succeed (no false serialization)", async () => {
    const first = await executeRefundOrder(
      { orderId: ORDER_ID, amount: 3000, idempotencyKey: "r1-seq-1" },
      adminContext(),
    );
    expect(first.status).toBe("refunded");
    const second = await executeRefundOrder(
      { orderId: ORDER_ID, amount: 4000, idempotencyKey: "r1-seq-2" },
      adminContext(),
    );
    expect(second.status).toBe("refunded");
    expect(refundedTotal()).toBe(7000);
    expect(st.adapterRefund).toHaveBeenCalledTimes(2);
  });
});

describe("R1: ledger update persistence failure fails closed", () => {
  it("provider success + ledger write failure throws REFUND_LEDGER_PERSIST_FAILED, skips settlement, keeps row unconfirmed", async () => {
    st.failUpdatesWith = "simulated persist outage";

    await expect(
      executeRefundOrder(
        { orderId: ORDER_ID, amount: 3000, idempotencyKey: "r1-persist-1" },
        adminContext(),
      ),
    ).rejects.toThrow("REFUND_LEDGER_PERSIST_FAILED");

    // Provider was called (money may have moved) but nothing is confirmed.
    expect(st.adapterRefund).toHaveBeenCalledTimes(1);
    // Fail closed: no payment-status flip, no partial audit recorded as success.
    expect(st.updateHandler).not.toHaveBeenCalled();
    expect(st.auditRows).toHaveLength(0);
    // Ledger row is NOT marked refunded.
    expect(st.ledger).toHaveLength(1);
    expect(st.ledger[0]).toMatchObject({
      order_id: ORDER_ID,
      idempotency_key: "r1-persist-1",
      amount_cents: 3000,
      status: "processing",
    });
  });
});

describe("R1: legitimate partial refunds produce no false reconciliation drift", () => {
  function reconcileSupabase(refundRows: any[], paymentRows: any[]) {
    return {
      from: (table: string) => ({
        select: () => {
          if (table === "refund_requests") {
            return Promise.resolve({ data: refundRows, error: null });
          }
          return Promise.resolve({ data: paymentRows, error: null });
        },
      }),
    };
  }

  it("partial 3,000 of 10,000 with payment paid: no drift", async () => {
    const result = await reconcileRefundState(
      reconcileSupabase(
        [
          {
            id: "r1",
            order_id: ORDER_ID,
            rail_id: "manual-duitnow",
            amount_cents: 3000,
            status: "refunded",
            provider_ref: "prov-r1-seq-1",
          },
        ],
        [{ id: PAYMENT_ID, order_id: ORDER_ID, amount_cents: 10_000, status: "paid" }],
      ) as any,
    );
    expect(result.driftCount).toBe(0);
    expect(result.ok).toBe(true);
  });

  it("partial 3,000 of 10,000 with payment succeeded: no drift", async () => {
    const result = await reconcileRefundState(
      reconcileSupabase(
        [
          {
            id: "r1",
            order_id: ORDER_ID,
            rail_id: "manual-duitnow",
            amount_cents: 3000,
            status: "refunded",
            provider_ref: "prov-r1-seq-1",
          },
        ],
        [{ id: PAYMENT_ID, order_id: ORDER_ID, amount_cents: 10_000, status: "succeeded" }],
      ) as any,
    );
    expect(result.driftCount).toBe(0);
    expect(result.ok).toBe(true);
  });

  it("full 10,000 of 10,000 with payment still paid: still drifts (payment must flip)", async () => {
    const result = await reconcileRefundState(
      reconcileSupabase(
        [
          {
            id: "r1",
            order_id: ORDER_ID,
            rail_id: "manual-duitnow",
            amount_cents: 10_000,
            status: "refunded",
            provider_ref: "prov-full",
          },
        ],
        [{ id: PAYMENT_ID, order_id: ORDER_ID, amount_cents: 10_000, status: "paid" }],
      ) as any,
    );
    expect(result.ok).toBe(false);
    expect(result.driftCount).toBe(1);
    expect(result.drifts[0].driftType).toBe("ledger_mismatch");
  });

  it("cumulative 12,000 over 10,000 capture: drifts amount_mismatch", async () => {
    const result = await reconcileRefundState(
      reconcileSupabase(
        [
          {
            id: "r1",
            order_id: ORDER_ID,
            rail_id: "manual-duitnow",
            amount_cents: 6000,
            status: "refunded",
            provider_ref: "prov-a",
          },
          {
            id: "r2",
            order_id: ORDER_ID,
            rail_id: "manual-duitnow",
            amount_cents: 6000,
            status: "refunded",
            provider_ref: "prov-b",
          },
        ],
        [{ id: PAYMENT_ID, order_id: ORDER_ID, amount_cents: 10_000, status: "paid" }],
      ) as any,
    );
    expect(result.ok).toBe(false);
    expect(result.driftCount).toBeGreaterThanOrEqual(1);
    expect(result.drifts.some((d) => d.driftType === "amount_mismatch")).toBe(true);
  });
});
