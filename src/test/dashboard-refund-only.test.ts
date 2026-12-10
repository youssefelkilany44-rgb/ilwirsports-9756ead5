/**
 * Refunds are dashboard-only. The HitPay API rail is refused before any ledger
 * claim or provider call; "Mark as refunded" records a dashboard refund
 * (provider reference required, unique key, settles through settle_order_refund).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";

const ORDER = "26ba7c6d-0047-45cd-afe1-184b019fdc67";
const st = vi.hoisted(() => ({ ledger: [] as any[], adapter: vi.fn(), inserts: 0 }));

vi.mock("@/integrations/supabase/client.server", () => {
  const q = (table: string) => {
    const o: any = {
      select: () => o, eq: () => o, in: () => o, order: () => o, limit: () => o, is: () => o,
      insert: async () => { st.inserts++; return { error: null }; },
      update: () => o,
      maybeSingle: async () =>
        table === "payments"
          ? { data: { id: "pay-1", order_id: ORDER, provider: "hitpay", provider_ref: "pr-1", amount_cents: 3000, status: "succeeded" }, error: null }
          : table === "orders" ? { data: { payment_mode: "live" }, error: null } : { data: null, error: null },
      then: (r: any) => Promise.resolve({ data: [], error: null }).then(r),
    };
    return o;
  };
  return { supabaseAdmin: { from: q, rpc: vi.fn(async () => ({ data: { settled: true }, error: null })) } };
});
vi.mock("@/lib/hitpay-runtime.server", () => ({
  resolveHitpayRuntime: async () => ({ mode: "live", apiKey: "k", salt: "s" }),
}));
vi.mock("@/lib/refund/adapters", () => ({
  getRefundAdapter: () => ({ railId: "hitpay-online", refund: (...a: any[]) => (st.adapter as any)(...a) }),
}));
vi.mock("@/lib/payment-audit.server", () => ({ logPaymentAudit: async () => {} }));

import { executeRefundOrder, hitpayApiRefundsEnabled, resolveOrderRefundMode } from "@/lib/refund/refund-order";
import { executeRecordDashboardRefund, dashboardRefundKey, DASHBOARD_REFUND_NOTE } from "@/lib/refund/dashboard-refund";

const adminCtx = () => ({ supabase: { rpc: vi.fn().mockResolvedValue({ data: true, error: null }) }, userId: "admin" });

it("refuses provider refund mode resolution for a free order", async () => {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: { payment_mode: "free" }, error: null }),
  };
  await expect(resolveOrderRefundMode({ from: () => query }, ORDER)).rejects.toThrow("REFUND_MODE_UNKNOWN");
});

describe("HitPay API refund rail is off by default", () => {
  const prev = process.env.HITPAY_API_REFUNDS_ENABLED;
  beforeEach(() => { delete process.env.HITPAY_API_REFUNDS_ENABLED; st.adapter.mockReset(); st.inserts = 0; });
  afterEach(() => { if (prev === undefined) delete process.env.HITPAY_API_REFUNDS_ENABLED; else process.env.HITPAY_API_REFUNDS_ENABLED = prev; });

  it("flag is off when the env is unset", () => {
    expect(hitpayApiRefundsEnabled()).toBe(false);
  });
  it("executeRefundOrder refuses a HitPay order before any claim or provider call", async () => {
    await expect(executeRefundOrder({ orderId: ORDER, idempotencyKey: `refund:${ORDER}:full` }, adminCtx()))
      .rejects.toThrow(/REFUND_DASHBOARD_ONLY/);
    expect(st.adapter).not.toHaveBeenCalled();
    expect(st.inserts).toBe(0);
  });
  it("MCP store_refund_order refuses HitPay orders with dashboard_only before any token", () => {
    const src = readFileSync("src/lib/store-order-ops.server.ts", "utf8");
    const i = src.indexOf('fail("dashboard_only"');
    expect(i).toBeGreaterThan(0);
    expect(i).toBeLessThan(src.indexOf("issueConfirmToken({\n    actorId: userId,\n    tool: \"store_refund_order\""));
  });
  it("admin order page no longer offers the HitPay refund button, only Mark as refunded", () => {
    const ui = readFileSync("src/components/admin/OrderDetailActions.tsx", "utf8");
    expect(ui).toContain("Mark as refunded");
    expect(ui).toContain("Refunds are issued in the HitPay dashboard");
    expect(ui).toContain("!manualRefundRail");
  });
});

// ---- record-only "Mark as refunded" ----
function fakeAdmin(opts: { captured?: number; ledger?: any[] } = {}) {
  const ledger: any[] = [...(opts.ledger ?? [])];
  const settleCalls: string[] = [];
  const a: any = {
    ledger, settleCalls,
    rpc: async (_n: string, args: any) => { settleCalls.push(args._key); return { data: { settled: true }, error: null }; },
    from: (table: string) => {
      let key: string | null = null; let ins: any = null;
      const o: any = {
        select: () => o, order: () => o, limit: () => o,
        in: () => o,
        eq: (c: string, v: any) => { if (c === "idempotency_key") key = v; return o; },
        insert: async (row: any) => {
          if (ledger.some((r) => r.idempotency_key === row.idempotency_key)) return { error: { code: "23505", message: "dup" } };
          ledger.push(row); ins = row; return { error: null };
        },
        maybeSingle: async () => {
          if (table === "payments") return { data: { id: "pay-1", amount_cents: opts.captured ?? 10000, status: "succeeded" }, error: null };
          return { data: ledger.find((r) => r.idempotency_key === key) ?? null, error: null };
        },
        then: (r: any) => Promise.resolve({ data: ledger.filter((x) => ["refunded", "processing", "UNVERIFIED"].includes(x.status)), error: null }).then(r),
      };
      return o;
    },
  };
  return a;
}

describe("Mark as refunded (record-only)", () => {
  it("requires a provider reference", async () => {
    await expect(executeRecordDashboardRefund({ orderId: ORDER, providerRef: " " }, adminCtx(), fakeAdmin()))
      .rejects.toThrow(/REFERENCE_REQUIRED/);
  });
  it("records a full dashboard refund once: unique key, note, settles, no provider call", async () => {
    const admin = fakeAdmin();
    const r = await executeRecordDashboardRefund({ orderId: ORDER, providerRef: "HP-REF-1" }, adminCtx(), admin);
    expect(r).toMatchObject({ status: "refunded", amountCents: 10000, alreadyApplied: false, fullyRefunded: true });
    expect(admin.ledger).toHaveLength(1);
    expect(admin.ledger[0]).toMatchObject({
      idempotency_key: dashboardRefundKey(ORDER, "HP-REF-1"), status: "refunded", provider_ref: "HP-REF-1",
      rail_id: "hitpay-online", restock_requested: false, amount_cents: 10000,
    });
    expect(admin.ledger[0].reason).toContain(DASHBOARD_REFUND_NOTE);
    expect(admin.settleCalls).toEqual([admin.ledger[0].idempotency_key]);
    // replay with the same reference never adds a second row
    const again = await executeRecordDashboardRefund({ orderId: ORDER, providerRef: "hp-ref-1" }, adminCtx(), admin);
    expect(again.alreadyApplied).toBe(true);
    expect(admin.ledger).toHaveLength(1);
  });
  it("partial then remainder: cumulative cap holds", async () => {
    const admin = fakeAdmin();
    const a = await executeRecordDashboardRefund({ orderId: ORDER, providerRef: "REF-1", amountCents: 4000 }, adminCtx(), admin);
    expect(a.fullyRefunded).toBe(false);
    await expect(executeRecordDashboardRefund({ orderId: ORDER, providerRef: "REF-2", amountCents: 7000 }, adminCtx(), admin))
      .rejects.toThrow(/EXCEEDS_CAPTURED_AMOUNT/);
    const b = await executeRecordDashboardRefund({ orderId: ORDER, providerRef: "REF-2" }, adminCtx(), admin);
    expect(b).toMatchObject({ amountCents: 6000, fullyRefunded: true });
    await expect(executeRecordDashboardRefund({ orderId: ORDER, providerRef: "REF-3" }, adminCtx(), admin))
      .rejects.toThrow(/ALREADY_FULLY_REFUNDED/);
  });
  it("refuses while another refund is processing or UNVERIFIED", async () => {
    const admin = fakeAdmin({ ledger: [{ idempotency_key: "x", status: "UNVERIFIED", amount_cents: 100 }] });
    await expect(executeRecordDashboardRefund({ orderId: ORDER, providerRef: "REF-1" }, adminCtx(), admin))
      .rejects.toThrow(/REFUND_ALREADY_IN_FLIGHT/);
  });
  it("non-admin is refused", async () => {
    const ctx = { supabase: { rpc: vi.fn().mockResolvedValue({ data: false, error: null }) }, userId: "u" };
    await expect(executeRecordDashboardRefund({ orderId: ORDER, providerRef: "REF-1" }, ctx, fakeAdmin()))
      .rejects.toThrow(/FORBIDDEN_NOT_ADMIN/);
  });
});

describe("parked refund webhooks alert admins", () => {
  it("acknowledgeReconciliation notifies on refund_* parked reasons", () => {
    const src = readFileSync("src/routes/api.public.webhooks.hitpay.ts", "utf8");
    expect(src).toContain("refund_(reconciliation_required|reference_missing|binding_mismatch)");
    expect(src).toContain("admin_refund_parked:");
  });
});
