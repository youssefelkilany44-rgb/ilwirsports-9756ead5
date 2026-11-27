import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { summariseStoreToday, needsAttention, STORE_TZ } from "@/lib/store-today";
import { DISPATCH_SLA_HOURS } from "@/lib/order-fulfilment-sla";

/**
 * /admin/store opened on an inventory count and a grid of tiles that link to
 * other tiles. An operator opening the shop asks two questions — did anything
 * happen, and is anything waiting on me — and the page answered neither.
 * admin.orders.tsx does compute a "needs action" pill, but from the page of
 * rows it happens to have loaded, so it is a count of what is on screen.
 *
 * The aggregation is pure and time-injectable, which is the only way to test a
 * 48-hour deadline without waiting two days.
 */

// 2026-09-07 14:00 Kuala Lumpur = 06:00 UTC.
const NOW = new Date("2026-09-07T06:00:00Z");
const order = (over: Partial<Parameters<typeof summariseStoreToday>[0][number]> = {}) => ({
  id: "o1",
  status: "paid",
  total_cents: 7900,
  currency: "MYR",
  payment_mode: "live",
  created_at: "2026-09-07T02:00:00Z",
  paid_at: "2026-09-07T02:00:00Z",
  ...over,
});

describe("today is the SHOP's today", () => {
  it("uses Kuala Lumpur, not the server clock", () => {
    expect(STORE_TZ).toBe("Asia/Kuala_Lumpur");
    // 2026-09-07T17:30Z is already 8 September in KL (UTC+8). A UTC-based
    // "today" would post that order to the wrong day's revenue — the bug class
    // this app has already shipped four times.
    const summary = summariseStoreToday(
      [order({ paid_at: "2026-09-07T17:30:00Z", created_at: "2026-09-07T17:30:00Z" })],
      new Date("2026-09-07T17:35:00Z"),
    );
    expect(summary.date).toBe("2026-09-08");
    expect(summary.ordersPaidToday).toBe(1);
  });

  it("counts money that landed today, and the trailing seven days", () => {
    const summary = summariseStoreToday(
      [
        order({ id: "today", total_cents: 21263 }),
        order({ id: "3d", total_cents: 10000, paid_at: "2026-09-04T02:00:00Z" }),
        order({ id: "20d", total_cents: 99999, paid_at: "2026-08-18T02:00:00Z" }),
      ],
      NOW,
    );
    expect(summary.paidTodayCents).toBe(21263);
    expect(summary.paidWeekCents).toBe(31263);
    expect(summary.ordersPaidToday).toBe(1);
  });

  it("never counts a future-dated row as revenue", () => {
    // A row timestamped ahead of the clock is a data problem, not cash. The
    // owner reads this figure as money in the bank.
    const summary = summariseStoreToday(
      [order({ paid_at: "2026-09-20T02:00:00Z", created_at: "2026-09-20T02:00:00Z" })],
      NOW,
    );
    expect(summary.paidTodayCents).toBe(0);
    expect(summary.paidWeekCents).toBe(0);
  });

  it("counts shipped and delivered orders as paid revenue", () => {
    // NEGATIVE CONTROL for the status set: fulfilling an order must not erase
    // the sale from the week's total.
    for (const status of ["paid", "packed", "shipped", "delivered"]) {
      expect(summariseStoreToday([order({ status })], NOW).paidTodayCents).toBe(7900);
    }
    for (const status of ["pending", "failed", "cancelled", "abandoned"]) {
      expect(summariseStoreToday([order({ status })], NOW).paidTodayCents).toBe(0);
    }
  });

  it("SF09: never counts sandbox or unknown-mode money as verified live value", () => {
    const summary = summariseStoreToday(
      [
        order({ id: "sb", total_cents: 50000, payment_mode: "sandbox" }),
        order({ id: "live", total_cents: 7900, payment_mode: "live" }),
        order({ id: "legacy", total_cents: 1000, payment_mode: null }),
      ],
      NOW,
    );
    expect(summary.paidTodayCents).toBeNull();
    expect(summary.paidWeekCents).toBeNull();
    expect(summary.ordersPaidToday).toBe(1);
  });
});

describe("SF09: merchant statistics exclude sandbox orders", () => {
  const admin = readFileSync("src/lib/store-admin.functions.ts", "utf8");
  const brain = readFileSync("src/lib/store-brain-insights.server.ts", "utf8");
  it("filters the analytics live-orders read and the brain paid-orders read", () => {
    const filter = '.or("payment_mode.is.null,payment_mode.neq.sandbox")';
    expect(admin).toContain("getStoreAnalyticsMoneyScopeError");
    expect(admin).toContain(filter);
    const brainRead = brain.slice(brain.indexOf('.in("status",["paid"'));
    expect(brainRead.slice(0, 200)).toContain(filter);
  });
});

describe("R53 explicit monetary scope", () => {
  it("never mixes foreign or missing currency into MYR", () => {
    for (const currency of ["USD", null, "myr"]) {
      const summary = summariseStoreToday([order({currency})], NOW);
      expect(summary.paidTodayCents).toBeNull();
      expect(summary.paidWeekCents).toBeNull();
      expect(summary.ordersPaidToday).toBe(1);
      expect(summary.moneyBasis).toBe("explicit_live_order_status_value_not_capture");
    }
  });
  it("keeps a real zero for sandbox-only and distinguishes a prior-day unknown", () => {
    expect(summariseStoreToday([order({payment_mode:"sandbox"})],NOW).paidTodayCents).toBe(0);
    const summary = summariseStoreToday([order(), order({id:"prior",payment_mode:null,paid_at:"2026-09-06T02:00:00Z"})],NOW);
    expect(summary.paidTodayCents).toBe(7900);
    expect(summary.paidWeekCents).toBeNull();
  });
});

describe("work owed", () => {
  it("flags an order past the dispatch deadline, using the existing SLA", () => {
    const stale = new Date(NOW.getTime() - (DISPATCH_SLA_HOURS + 1) * 3_600_000).toISOString();
    const summary = summariseStoreToday(
      [order({ id: "late", paid_at: stale, created_at: stale })],
      NOW,
    );
    expect(summary.awaitingDispatch).toBe(1);
    expect(summary.late).toBe(1);
    expect(needsAttention(summary)).toBe(true);
  });

  it("does not flag one that is still inside it", () => {
    const recent = new Date(NOW.getTime() - 3 * 3_600_000).toISOString();
    const summary = summariseStoreToday(
      [order({ paid_at: recent, created_at: recent })],
      NOW,
    );
    expect(summary.awaitingDispatch).toBe(1);
    expect(summary.late).toBe(0);
    expect(needsAttention(summary)).toBe(false);
  });

  it("separates unpaid, failed and refund-requested", () => {
    const summary = summariseStoreToday(
      [
        order({ id: "a", status: "pending" }),
        order({ id: "b", status: "failed" }),
        order({ id: "c", status: "refund_requested" }),
      ],
      NOW,
    );
    expect(summary.pendingPayment).toBe(1);
    expect(summary.failedPayments).toBe(1);
    expect(summary.refundRequests).toBe(1);
    expect(summary.awaitingDispatch).toBe(0);
    expect(needsAttention(summary)).toBe(true);
  });

  it("a quiet morning is quiet, not silently broken", () => {
    const summary = summariseStoreToday([], NOW);
    expect(summary.paidTodayCents).toBe(0);
    expect(needsAttention(summary)).toBe(false);
    expect(summary.date).toBe("2026-09-07");
  });
});

describe("the surface behind it", () => {
  const server = readFileSync("src/lib/store-admin.functions.ts", "utf8");
  const strip = readFileSync("src/components/admin/StoreTodayStrip.tsx", "utf8");
  const shell = readFileSync("src/routes/admin.store.tsx", "utf8");

  it("is admin-gated and reads with the service client", () => {
    const fn = server.slice(server.indexOf("export const getStoreToday"), server.indexOf("export const getStoreToday") + 1800);
    expect(fn).toContain("requireSupabaseAuth");
    expect(fn).toContain("await assertAdmin(supabase, userId)");
    expect(fn).toContain("supabaseAdmin");
  });

  it("throws rather than reporting a quiet morning it could not verify", () => {
    const fn = server.slice(server.indexOf("export const getStoreToday"), server.indexOf("export const getStoreToday") + 1800);
    expect(fn).toContain("STORE_TODAY_UNAVAILABLE");
    expect(fn).not.toMatch(/if \(error\) return \{/);
  });

  it("projects the payment timestamp used by revenue and fulfilment summaries", () => {
    const fn = server.slice(server.indexOf("export const getStoreToday"), server.indexOf("export const getStoreToday") + 1800);
    expect(fn).toContain('select("id, status, total_cents, currency, created_at, paid_at, updated_at, payment_mode", { count: "exact" })');
  });

  it("leads the overview, before stock counts and before the tile menu", () => {
    expect(shell).toContain("<StoreTodayStrip />");
    expect(shell.indexOf("<StoreTodayStrip />")).toBeLessThan(shell.indexOf("<InventoryMatrix />"));
  });

  it("does not build a second orders system", () => {
    // The lateness rule is the existing helper, not a second opinion about it.
    const lib = readFileSync("src/lib/store-today.ts", "utf8");
    expect(lib).toContain('from "@/lib/order-fulfilment-sla"');
    expect(lib).not.toMatch(/48\s*\*\s*3_?600_?000/);
    expect(lib).toContain("AWAITING_DISPATCH");
  });

  it("only turns a tile red when the number is real", () => {
    // A red badge on a zero is how an operator learns to ignore red badges.
    expect(strip).toContain("urgent={today.late > 0}");
    expect(strip).toContain("urgent={today.refundRequests > 0}");
    expect(strip).toContain("urgent={today.failedPayments > 0}");
  });

  it("falls back when paid_at is missing but fails loudly otherwise", () => {
    const fn = server.slice(server.indexOf("export const getStoreToday"), server.indexOf("export const getStoreToday") + 1800);
    expect(fn).toContain("PGRST204");
    expect(fn).toContain("42703");
    expect(fn).toContain('select("id, status, total_cents, currency, created_at, updated_at, payment_mode", { count: "exact" })');
  });
});

describe("paid_at forward migration", () => {
  it("exists and adds paid_at to public.orders", () => {
    const sql = readFileSync(
      "supabase/migrations/20260912120000_orders_paid_at.sql",
      "utf8",
    );
    expect(sql).toContain("ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS paid_at");
  });
});
