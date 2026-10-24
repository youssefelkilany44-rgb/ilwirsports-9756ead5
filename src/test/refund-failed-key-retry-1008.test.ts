/**
 * Spec 018 FR-018-01 — a `failed` refund attempt (never reached the provider)
 * must not make the order permanently unrefundable. The admin button always
 * uses `refund:<order>:full`; live 2026-10-08 order 26ba7c6d burned that key
 * on a missing-credentials attempt and every later click returned the stale
 * row as "alreadyApplied".
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { executeRefundOrder } from "@/lib/refund/refund-order";

const ORDER = "26ba7c6d-0047-45cd-afe1-184b019fdc67";
const KEY = `refund:${ORDER}:full`;

const st = vi.hoisted(() => ({ ledger: [] as any[], adapter: vi.fn(), seq: 0 }));

vi.mock("@/integrations/supabase/client.server", () => {
  class B {
    eqs: Array<[string, any]> = [];
    ins: Array<[string, any[]]> = [];
    nulls: string[] = [];
    up: any = null;
    insert_: any = null;
    wantRows = false;
    constructor(public table: string) {}
    select() { this.wantRows = true; return this; }
    eq(c: string, v: any) { this.eqs.push([c, v]); return this; }
    in(c: string, v: any[]) { this.ins.push([c, v]); return this; }
    is(c: string, v: any) { if (v === null) this.nulls.push(c); return this; }
    order() { return this; }
    limit() { return this; }
    insert(p: any) { this.insert_ = p; return this; }
    update(p: any) { this.up = p; return this; }
    m(r: any) {
      return this.eqs.every(([c, v]) => r[c] === v) && this.ins.every(([c, v]) => v.includes(r[c])) &&
        this.nulls.every((c) => r[c] == null);
    }
    async maybeSingle() {
      if (this.table === "payments") {
        return { data: { id: "pay-1", order_id: ORDER, provider: "hitpay", provider_ref: "pr-1", amount_cents: 3000, status: "succeeded" }, error: null };
      }
      if (this.table === "orders") return { data: { payment_mode: "sandbox" }, error: null };
      return { data: st.ledger.find((r) => this.m(r)) ?? null, error: null };
    }
    then(res: any, rej: any) {
      if (this.insert_) {
        if (st.ledger.some((r) => r.idempotency_key === this.insert_.idempotency_key)) {
          return Promise.resolve({ error: { message: "duplicate key" } }).then(res, rej);
        }
        st.ledger.push({ id: `rr-${++st.seq}`, ...this.insert_ });
        return Promise.resolve({ error: null }).then(res, rej);
      }
      if (this.up) {
        const hit = st.ledger.filter((r) => this.m(r));
        hit.forEach((r) => Object.assign(r, this.up));
        return Promise.resolve({ data: this.wantRows ? hit.map((r) => ({ id: r.id })) : null, error: null }).then(res, rej);
      }
      if (this.table === "payments" || this.table === "orders") return this.maybeSingle().then(res, rej);
      return Promise.resolve({ data: st.ledger.filter((r) => this.m(r)), error: null }).then(res, rej);
    }
  }
  return { supabaseAdmin: { from: (t: string) => new B(t), rpc: vi.fn(async () => ({ data: { settled: true }, error: null })) } };
});
// C2-05: the refund path takes the HitPay key from the runtime resolver before it calls the adapter. These
// tests pin the adapter and the retry contract, not key lookup, so the resolver returns a sandbox test key.
vi.mock("@/lib/hitpay-runtime.server", () => ({
  resolveHitpayRuntime: async () => ({ mode: "sandbox", apiKey: "sandbox-test-key", salt: "sandbox-test-salt" }),
}));
vi.mock("@/lib/refund/adapters", () => ({
  getRefundAdapter: () => ({ railId: "hitpay-online", refund: (...a: any[]) => (st.adapter as any)(...a) }),
}));
vi.mock("@/lib/payment-audit.server", () => ({ logPaymentAudit: async () => {} }));

const ctx = () => ({ supabase: { rpc: vi.fn().mockResolvedValue({ data: true, error: null }) }, userId: "admin" });
const failedRow = () => ({
  id: "3f848daa", order_id: ORDER, idempotency_key: KEY, rail_id: "hitpay-online", amount_cents: 3000,
  status: "failed", provider_ref: null, response_payload: { error: "no sandbox HitPay API key" },
});

beforeEach(() => {
  st.ledger.length = 0;
  st.seq = 0;
  st.adapter.mockReset();
  st.adapter.mockImplementation(async (_r: any, amount: number) => ({ providerRef: "hp-refund-1", amount }));
});

describe("refund: a failed (never-sent) attempt can be retried with the same key", () => {
  it("re-claims the failed row, calls the provider once and records refunded", async () => {
    st.ledger.push(failedRow());
    const r = await executeRefundOrder({ orderId: ORDER, idempotencyKey: KEY }, ctx());
    expect(r.status).toBe("refunded");
    expect(r.alreadyApplied).toBe(false);
    expect(st.adapter).toHaveBeenCalledTimes(1);
    expect(st.ledger).toHaveLength(1);
    expect(st.ledger[0]).toMatchObject({ status: "refunded", provider_ref: "hp-refund-1" });
    expect(st.ledger[0].response_payload.retry_of_failed_attempt.error).toContain("no sandbox");
  });

  it("negative control: a refunded row is still returned as alreadyApplied (no second provider call)", async () => {
    st.ledger.push({ ...failedRow(), status: "refunded", provider_ref: "hp-old" });
    const r = await executeRefundOrder({ orderId: ORDER, idempotencyKey: KEY }, ctx());
    expect(r.alreadyApplied).toBe(true);
    expect(st.adapter).not.toHaveBeenCalled();
  });

  it("negative control: an UNVERIFIED row (provider outcome unknown) is never re-sent", async () => {
    st.ledger.push({ ...failedRow(), status: "UNVERIFIED" });
    const r = await executeRefundOrder({ orderId: ORDER, idempotencyKey: KEY }, ctx());
    expect(r.status).toBe("UNVERIFIED");
    expect(st.adapter).not.toHaveBeenCalled();
  });

  it("a failed row with a different amount is a payload mismatch, not a retry", async () => {
    st.ledger.push(failedRow());
    await expect(executeRefundOrder({ orderId: ORDER, amount: 1000, idempotencyKey: KEY }, ctx())).rejects.toThrow(
      /IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD/,
    );
    expect(st.adapter).not.toHaveBeenCalled();
  });

  it("two concurrent retries of the same failed key: exactly one reaches the provider", async () => {
    st.ledger.push(failedRow());
    const res = await Promise.allSettled([
      executeRefundOrder({ orderId: ORDER, idempotencyKey: KEY }, ctx()),
      executeRefundOrder({ orderId: ORDER, idempotencyKey: KEY }, ctx()),
    ]);
    expect(st.adapter).toHaveBeenCalledTimes(1);
    expect(res.filter((r) => r.status === "fulfilled").length).toBeGreaterThanOrEqual(1);
  });
});
