import { describe, it, expect, vi, beforeEach } from "vitest";
import { executeRefundOrder } from "@/lib/refund/refund-order";

/**
 * Packet R0: Refund Reconciliation & Partial Refund Cumulative Hardening.
 *
 * Hermetic suite (no network, no DB, no provider): supabaseAdmin, the rail
 * adapter registry, updatePaymentStatus, and logPaymentAudit are all mocked.
 * The in-memory ledger mimics the refund_requests table across calls.
 */

const ORDER_ID = "550e8400-e29b-41d4-a716-446655440000";
const ORDER_OTHER = "660e8400-e29b-41d4-a716-446655440001";
const PAYMENT_ID = "770e8400-e29b-41d4-a716-446655440002";
const TOTAL_CAPTURED = 10_000;

const st = vi.hoisted(() => ({
  ledger: [] as any[],
  paymentsByOrder: {} as Record<string, any>,
  auditRows: [] as any[],
  adapterRefund: vi.fn(),
  updateHandler: vi.fn(),
  settle: vi.fn(),
  idSeq: 0,
  orderStatus: "paid",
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
      if (this.table === "orders") return { data: { status: st.orderStatus }, error: null };
      if (this.table === "payments") {
        const orderEq = this.eqs.find(([c]) => c === "order_id");
        const payment = orderEq ? (st.paymentsByOrder[orderEq[1] as string] ?? null) : null;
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
  return {
    supabaseAdmin: {
      from: (table: string) => new Builder(table),
      rpc: (...args: any[]) => st.settle(...args),
    },
  };
});

vi.mock("@/lib/refund/adapters", () => ({
  getRefundAdapter: () => ({
    railId: "manual-duitnow",
    refund: (...args: any[]) => (st.adapterRefund as any)(...args),
  }),
}));

vi.mock("@/lib/admin-payment-status.server", () => ({
  updatePaymentStatusCore: (...args: any[]) => (st.updateHandler as any)(...args),
}));

vi.mock("@/lib/payment-audit.server", () => ({
  logPaymentAudit: async (row: any) => {
    st.auditRows.push(row);
  },
}));

function seedPayment(orderId: string, amountCents = TOTAL_CAPTURED) {
  st.paymentsByOrder[orderId] = {
    id: PAYMENT_ID,
    order_id: orderId,
    payment_method: "manual_duitnow",
    amount_cents: amountCents,
    status: "succeeded",
    payment_ref: "BANK-REF-1",
  };
}

function seedLedgerRow(row: any) {
  st.idSeq += 1;
  st.ledger.push({ id: `rr-${st.idSeq}`, rail_id: "manual-duitnow", ...row });
}

function adminContext() {
  return {
    supabase: { rpc: vi.fn().mockResolvedValue({ data: true, error: null }) },
    userId: "admin-uid",
  };
}

function ledgerTotal() {
  return st.ledger
    .filter((r: any) => r.status === "refunded")
    .reduce((sum: number, r: any) => sum + (r.amount_cents || 0), 0);
}

beforeEach(() => {
  st.ledger.length = 0;
  st.auditRows.length = 0;
  st.paymentsByOrder = {};
  st.idSeq = 0;
  st.orderStatus = "paid";
  vi.clearAllMocks();
  seedPayment(ORDER_ID);
  seedPayment(ORDER_OTHER);
  st.adapterRefund.mockImplementation(async (_row: any, amount: number, key: string) => ({
    providerRef: `prov-${key}`,
    amount,
  }));
  st.updateHandler.mockResolvedValue({ ok: true });
  st.settle.mockReset().mockResolvedValue({ data: { settled: true }, error: null });
});

it("refuses a manual bank refund without a completed transfer reference before claiming the ledger", async () => {
  delete st.paymentsByOrder[ORDER_ID].payment_ref;
  st.paymentsByOrder[ORDER_ID].provider_ref = "original-purchase-receipt";
  await expect(
    executeRefundOrder(
      { orderId: ORDER_ID, idempotencyKey: "manual-no-bank-transfer" },
      adminContext(),
    ),
  ).rejects.toThrow(/MANUAL_REFUND_REQUIRES_BANK_TRANSFER/);
  expect(st.ledger).toHaveLength(0);
  expect(st.adapterRefund).not.toHaveBeenCalled();
});

describe("R0: partial refunds accumulate against a cumulative cap", () => {
  it("first partial refund (3,000 of 10,000) succeeds, audits, and leaves payment status NOT refunded", async () => {
    const res = await executeRefundOrder(
      { orderId: ORDER_ID, amount: 3000, idempotencyKey: "key-part-1" },
      adminContext(),
    );

    expect(res.status).toBe("refunded");
    expect(res.alreadyApplied).toBe(false);
    expect(res.amount).toBe(3000);
    expect(res.providerRef).toBe("prov-key-part-1");
    expect(st.adapterRefund).toHaveBeenCalledTimes(1);

    // Ledger row persisted as refunded.
    expect(st.ledger).toHaveLength(1);
    expect(st.ledger[0]).toMatchObject({
      order_id: ORDER_ID,
      idempotency_key: "key-part-1",
      amount_cents: 3000,
      status: "refunded",
      provider_ref: "prov-key-part-1",
    });

    // Partial settlement: durable audit, NO payment-status flip, NO restock path.
    expect(st.updateHandler).not.toHaveBeenCalled();
    expect(st.auditRows).toHaveLength(1);
    expect(st.auditRows[0]).toMatchObject({
      payment_id: PAYMENT_ID,
      actor_id: "admin-uid",
      action: "admin_partial_refund",
      previous_status: "succeeded",
      new_status: "succeeded",
    });
    expect(st.auditRows[0].reason).toContain("3000");
    expect(st.auditRows[0].reason).toContain("3000/10000");
  });

  it("second partial refund (4,000) succeeds and cumulative reaches 7,000", async () => {
    seedLedgerRow({
      order_id: ORDER_ID,
      idempotency_key: "key-part-1",
      amount_cents: 3000,
      status: "refunded",
      provider_ref: "prov-key-part-1",
    });

    const res = await executeRefundOrder(
      { orderId: ORDER_ID, amount: 4000, idempotencyKey: "key-part-2" },
      adminContext(),
    );

    expect(res.status).toBe("refunded");
    expect(res.alreadyApplied).toBe(false);
    expect(st.adapterRefund).toHaveBeenCalledTimes(1);
    expect(ledgerTotal()).toBe(7000);
    // Still partial: no payment-status delegation.
    expect(st.updateHandler).not.toHaveBeenCalled();
    expect(st.auditRows).toHaveLength(1);
    expect(st.auditRows[0].reason).toContain("7000/10000");
  });

  it("refund exceeding the remaining balance throws INVALID_AMOUNT without calling the adapter", async () => {
    seedLedgerRow({
      order_id: ORDER_ID,
      idempotency_key: "key-part-1",
      amount_cents: 3000,
      status: "refunded",
      provider_ref: "prov-key-part-1",
    });
    seedLedgerRow({
      order_id: ORDER_ID,
      idempotency_key: "key-part-2",
      amount_cents: 4000,
      status: "refunded",
      provider_ref: "prov-key-part-2",
    });

    await expect(
      executeRefundOrder(
        { orderId: ORDER_ID, amount: 4000, idempotencyKey: "key-overdraft" },
        adminContext(),
      ),
    ).rejects.toThrow(/INVALID_AMOUNT: Cumulative refund amount \(11000\)/);
    await expect(
      executeRefundOrder(
        { orderId: ORDER_ID, amount: 4000, idempotencyKey: "key-overdraft-2" },
        adminContext(),
      ).catch((e: any) => e.message),
    ).resolves.toContain("Available to refund: 3000 cents.");

    expect(st.adapterRefund).not.toHaveBeenCalled();
    expect(st.ledger).toHaveLength(2);
    expect(st.updateHandler).not.toHaveBeenCalled();
  });

  it("final refund reaches 100% and calls atomic local settlement", async () => {
    seedLedgerRow({
      order_id: ORDER_ID,
      idempotency_key: "key-part-1",
      amount_cents: 3000,
      status: "refunded",
      provider_ref: "prov-key-part-1",
    });
    seedLedgerRow({
      order_id: ORDER_ID,
      idempotency_key: "key-part-2",
      amount_cents: 4000,
      status: "refunded",
      provider_ref: "prov-key-part-2",
    });

    const res = await executeRefundOrder(
      { orderId: ORDER_ID, amount: 3000, idempotencyKey: "key-final" },
      adminContext(),
    );

    expect(res.status).toBe("refunded");
    expect(res.alreadyApplied).toBe(false);
    expect(ledgerTotal()).toBe(10_000);

    // Full settlement: exactly one delegation, opt-in restock defaults to false.
    expect(st.settle).toHaveBeenCalledWith("settle_order_refund", { _key: "key-final" });
    expect(st.ledger.at(-1).restock_requested).toBe(false);
    expect(st.updateHandler).not.toHaveBeenCalled();
    // No partial-refund audit on the full-settlement path.
    expect(st.auditRows.filter((r: any) => r.action === "admin_partial_refund")).toHaveLength(0);
  });

  it("full refund with explicit restock:true forwards restock:true", async () => {
    const res = await executeRefundOrder(
      { orderId: ORDER_ID, idempotencyKey: "key-full-restock", restock: true },
      adminContext(),
    );

    expect(res.status).toBe("refunded");
    expect(st.ledger[0]).toMatchObject({ restock_requested: true, payment_id: PAYMENT_ID });
    expect(st.settle).toHaveBeenCalledWith("settle_order_refund", { _key: "key-full-restock" });
  });
});

describe("R0: idempotency key parameter binding", () => {
  it("reusing a key with a different orderId throws IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD", async () => {
    seedLedgerRow({
      order_id: ORDER_ID,
      idempotency_key: "key-reuse-1",
      amount_cents: 3000,
      status: "refunded",
      provider_ref: "prov-key-reuse-1",
    });

    await expect(
      executeRefundOrder(
        { orderId: ORDER_OTHER, amount: 3000, idempotencyKey: "key-reuse-1" },
        adminContext(),
      ),
    ).rejects.toThrow("IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD");
    expect(st.adapterRefund).not.toHaveBeenCalled();
    expect(st.updateHandler).not.toHaveBeenCalled();
  });

  it("reusing a key with a different amount throws IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD", async () => {
    seedLedgerRow({
      order_id: ORDER_ID,
      idempotency_key: "key-reuse-2",
      amount_cents: 3000,
      status: "refunded",
      provider_ref: "prov-key-reuse-2",
    });

    await expect(
      executeRefundOrder(
        { orderId: ORDER_ID, amount: 4000, idempotencyKey: "key-reuse-2" },
        adminContext(),
      ),
    ).rejects.toThrow("IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD");
    expect(st.adapterRefund).not.toHaveBeenCalled();
    expect(st.updateHandler).not.toHaveBeenCalled();
  });

  it("replaying the identical key with identical payload returns alreadyApplied without moving money", async () => {
    seedLedgerRow({
      order_id: ORDER_ID,
      idempotency_key: "key-replay",
      amount_cents: 3000,
      status: "refunded",
      provider_ref: "prov-key-replay",
    });

    const res = await executeRefundOrder(
      { orderId: ORDER_ID, amount: 3000, idempotencyKey: "key-replay" },
      adminContext(),
    );

    expect(res.alreadyApplied).toBe(true);
    expect(res.status).toBe("refunded");
    expect(res.amount).toBe(3000);
    expect(res.providerRef).toBe("prov-key-replay");
    expect(st.adapterRefund).not.toHaveBeenCalled();
  });

  it("retries failed local settlement without issuing another provider refund", async () => {
    seedLedgerRow({
      order_id: ORDER_ID,
      idempotency_key: "full-incomplete",
      amount_cents: TOTAL_CAPTURED,
      status: "refunded",
      provider_ref: "prov-ref",
    });
    const input = { orderId: ORDER_ID, idempotencyKey: "full-incomplete" };
    st.settle.mockResolvedValueOnce({
      data: null,
      error: { message: "injected_reversal_failure" },
    });
    await expect(executeRefundOrder(input, adminContext())).rejects.toThrow(
      /REFUND_SETTLEMENT_RECONCILIATION_REQUIRED/,
    );
    await expect(executeRefundOrder(input, adminContext())).resolves.toMatchObject({
      status: "refunded",
      alreadyApplied: true,
    });
    expect(st.adapterRefund).not.toHaveBeenCalled();
    expect(st.settle).toHaveBeenCalledTimes(2);
  });
  it("binds restock intent to the original key", async () => {
    seedLedgerRow({
      order_id: ORDER_ID,
      idempotency_key: "intent",
      amount_cents: TOTAL_CAPTURED,
      status: "refunded",
      restock_requested: true,
    });
    await expect(
      executeRefundOrder(
        { orderId: ORDER_ID, idempotencyKey: "intent", restock: false },
        adminContext(),
      ),
    ).rejects.toThrow("IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD");
    expect(st.adapterRefund).not.toHaveBeenCalled();
    expect(st.settle).not.toHaveBeenCalled();
  });
});

describe("R0: concurrency guard", () => {
  it("rejects with REFUND_ALREADY_IN_FLIGHT when a different key is processing", async () => {
    seedLedgerRow({
      order_id: ORDER_ID,
      idempotency_key: "other-key",
      amount_cents: 2000,
      status: "processing",
      provider_ref: null,
    });

    await expect(
      executeRefundOrder(
        { orderId: ORDER_ID, amount: 1000, idempotencyKey: "new-key" },
        adminContext(),
      ),
    ).rejects.toThrow("REFUND_ALREADY_IN_FLIGHT");
    expect(st.adapterRefund).not.toHaveBeenCalled();
    expect(st.ledger).toHaveLength(1);
    expect(st.updateHandler).not.toHaveBeenCalled();
  });

  it("a settled partial refund under an old key does NOT block a new key (no false in-flight)", async () => {
    seedLedgerRow({
      order_id: ORDER_ID,
      idempotency_key: "old-key",
      amount_cents: 3000,
      status: "refunded",
      provider_ref: "prov-old-key",
    });

    const res = await executeRefundOrder(
      { orderId: ORDER_ID, amount: 4000, idempotencyKey: "brand-new-key" },
      adminContext(),
    );

    expect(res.status).toBe("refunded");
    expect(res.alreadyApplied).toBe(false);
    expect(st.adapterRefund).toHaveBeenCalledTimes(1);
  });
});

describe("R0: provider result validation", () => {
  it("mismatched provider amount is UNVERIFIED and never delegates to updatePaymentStatus", async () => {
    st.adapterRefund.mockImplementation(async (_row: any, _amount: number, key: string) => ({
      providerRef: `prov-${key}`,
      amount: 1, // wrong amount
    }));

    const res = await executeRefundOrder(
      { orderId: ORDER_ID, amount: 3000, idempotencyKey: "key-mismatch" },
      adminContext(),
    );

    expect(res.status).toBe("UNVERIFIED");
    expect(st.updateHandler).not.toHaveBeenCalled();
  });
});
