import { beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => {
  const state = {
    rows: {} as Record<string, Array<Record<string, unknown>>>,
    failures: new Set<string>(),
    counts: {} as Record<string, number | null>,
    reads: [] as Array<{ table: string; from: number; ids: string[] | null; exact: boolean }>,
  };
  const db = {
    from(table: string) {
      const filters: Array<(row: Record<string, unknown>) => boolean> = [];
      let ids: string[] | null = null;
      let exact = false;
      const query = {
        select(_columns: string, options?: { count: string }) { exact = options?.count === "exact"; return query; },
        in(field: string, values: string[]) {
          filters.push((row) => values.includes(String(row[field])));
          if (field === "order_id") ids = values;
          return query;
        },
        gte(field: string, value: string) {
          filters.push((row) => Date.parse(String(row[field])) >= Date.parse(value) || row[field] === "invalid");
          return query;
        },
        lt(field: string, value: string) {
          filters.push((row) => Date.parse(String(row[field])) < Date.parse(value) || row[field] === "invalid");
          return query;
        },
        order() { return query; },
        range(from: number, _to: number) {
          state.reads.push({ table, from, ids, exact });
          const rows = (state.rows[table] ?? []).filter((row) => filters.every((keep) => keep(row)));
          if (state.failures.has(table))
            return Promise.resolve({ data: null, error: { message: "unavailable" }, count: null });
          return Promise.resolve({
            data: rows.slice(from, from + 1), error: null,
            count: Object.prototype.hasOwnProperty.call(state.counts, table) ? state.counts[table] : rows.length,
          });
        },
      };
      return query;
    },
  };
  return { state, db };
});
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: fixture.db }));
import { readStoreBrainFinance } from "@/lib/store-brain-finance.server";
import { brainFinanceCohortHealth, summarizeBrainFinance, type BrainOrder } from "@/lib/store-brain-finance";

const now = new Date("2026-11-24T12:00:00.000Z");
const order = (id: string, patch: Partial<BrainOrder> = {}): BrainOrder => ({
  id, status: "paid", total_cents: 1000, created_at: "2026-11-23T00:00:00.000Z",
  payment_mode: "live", currency: "MYR", user_id: "account-a", ...patch,
});
const payment = (value: BrainOrder) => ({
  id: "payment-" + value.id, order_id: value.id!, status: value.status === "refunded" ? "refunded" : "succeeded",
  amount_cents: value.total_cents, created_at: value.created_at,
});
const load = () => readStoreBrainFinance(0, fixture.db as never, now);
beforeEach(() => {
  fixture.state.rows = { orders: [], payments: [], refund_requests: [] };
  fixture.state.failures.clear();
  fixture.state.counts = {};
  fixture.state.reads.length = 0;
});

describe("Store Brain original mode and currency authority", () => {
  it.each([null, undefined, "preview", "unknown"])("refuses original mode %s despite a captured payment", (mode) => {
    const value = order("legacy", { payment_mode: mode });
    expect(summarizeBrainFinance([value], [], [], [payment(value)])[0]).toMatchObject({
      state: "unavailable", reason: "original_payment_mode_unknown",
      grossCents: null, netCents: null, paidOrders: null, returningRate: null,
    });
  });

  it("keeps uncertainty in its original currency and does not sum nominal currencies", () => {
    const live = order("live"), unknown = order("legacy", { payment_mode: null, currency: "USD" });
    const result = summarizeBrainFinance([live, unknown], [], [], [payment(live), payment(unknown)]);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ currency: "MYR", state: "reconciled", netCents: 1000 });
    expect(result[1]).toMatchObject({ currency: "USD", state: "unavailable", netCents: null });
  });

  it("does not count duplicate order identity twice across reporting cohorts", () => {
    const value = order("duplicate");
    expect(summarizeBrainFinance([value], [value], [], [payment(value)])[0]).toMatchObject({
      state: "unavailable", reason: "invalid_order_identity_or_currency", paidOrders: null,
    });
  });

  it("retains real zero only for a currency observed in the comparable prior cohort", () => {
    const prior = order("prior", { currency: "SGD" });
    expect(summarizeBrainFinance([], [prior], [], [payment(prior)])[0]).toMatchObject({
      currency: "SGD", state: "reconciled", grossCents: 0, netCents: 0,
      previousNetCents: 1000, paidOrders: 0, aovCents: null, returningRate: null,
    });
    expect(summarizeBrainFinance([], [], [], [])).toEqual([]);
  });

  it("counts distinct registered buyers from active paid orders and keeps guests separate", () => {
    const a = order("a"), b = order("b"), guest = order("guest", { user_id: null });
    const prior = order("prior");
    expect(summarizeBrainFinance([a, b, guest], [prior], [], [a, b, guest, prior].map(payment))[0])
      .toMatchObject({ paidOrders: 3, accountBuyers: 1, repeatAccountBuyers: 1, returningAccountBuyers: 1, returningRate: 1 });
  });

  it("reports explicit exclusions and unknowns without rewriting their original modes", () => {
    const rows = [order("live"), order("sandbox", { payment_mode: "sandbox" }),
      order("free", { payment_mode: "free" }), order("legacy", { payment_mode: null, currency: null })];
    expect(brainFinanceCohortHealth(rows, [])).toEqual({
      currentOrders: 4, previousOrders: 0, explicitLiveOrders: 1,
      excludedSandboxOrders: 1, excludedFreeOrders: 1, unknownModeOrders: 1, unknownCurrencyOrders: 1,
    });
    expect(rows[3].payment_mode).toBeNull();
  });
});

describe("Store Brain finance source health", () => {
  it("returns complete empty without fabricating a MYR total", async () => {
    const result = await load();
    expect(result).toMatchObject({
      state: "empty", rows: [], reason: null,
      sourceHealth: { orders: "complete", payments: "complete", refunds: "complete",
        currentOrders: 0, previousOrders: 0, explicitLiveOrders: 0, unknownModeOrders: 0 },
    });
    expect(fixture.state.reads.map((read) => read.table)).toEqual(["orders"]);
  });

  it("keeps sandbox/free-only sources empty and reports their exact exclusions", async () => {
    fixture.state.rows.orders = [order("sandbox", { payment_mode: "sandbox" }), order("free", { payment_mode: "free" })];
    expect(await load()).toMatchObject({ state: "empty", rows: [], sourceHealth: {
      currentOrders: 2, excludedSandboxOrders: 1, excludedFreeOrders: 1, explicitLiveOrders: 0,
    } });
    expect(fixture.state.reads.every((read) => read.table === "orders")).toBe(true);
  });

  it("finishes smaller pages and requests capture/refund evidence only for explicit live orders", async () => {
    const live = order("live"), legacy = order("legacy", { payment_mode: null, currency: "USD" });
    fixture.state.rows.orders = [live, legacy, order("sandbox", { payment_mode: "sandbox" })];
    fixture.state.rows.payments = [payment(live), payment(legacy)];
    const result = await load();
    expect(result).toMatchObject({ state: "partial", sourceHealth: {
      orders: "complete", payments: "complete", refunds: "complete",
      currentOrders: 3, explicitLiveOrders: 1, unknownModeOrders: 1, excludedSandboxOrders: 1,
      modeBasis: "original_order_mode_explicit_live_only",
      accountBuyerBasis: "active_paid_order_accounts_excluding_fully_refunded",
    } });
    expect(fixture.state.reads.filter((read) => read.table === "orders").map((read) => read.from)).toEqual([0, 1, 2]);
    expect(fixture.state.reads.filter((read) => read.table !== "orders").every((read) => JSON.stringify(read.ids) === '["live"]')).toBe(true);
    expect(fixture.state.reads.every((read) => read.exact)).toBe(true);
  });

  it("leaves failed order population unknown instead of zero", async () => {
    fixture.state.failures.add("orders");
    expect(await load()).toMatchObject({ state: "unavailable", rows: [],
      reason: "orders_read_incomplete", sourceHealth: { orders: "unavailable", currentOrders: null, explicitLiveOrders: null } });
  });

  it.each([null, 10001])("refuses missing or excessive exact order count %s", async (count) => {
    fixture.state.counts.orders = count;
    expect(await load()).toMatchObject({ state: "unavailable", reason: "orders_read_incomplete" });
  });

  it.each(["payments", "refund_requests"])("names incomplete %s evidence without erasing verified order counts", async (table) => {
    const live = order("live");
    fixture.state.rows.orders = [live];
    fixture.state.rows.payments = [payment(live)];
    fixture.state.failures.add(table);
    const result = await load();
    expect(result).toMatchObject({ state: "unavailable", reason: "payment_or_refund_read_incomplete",
      sourceHealth: { orders: "complete", currentOrders: 1, explicitLiveOrders: 1,
        payments: table === "payments" ? "unavailable" : "complete",
        refunds: table === "refund_requests" ? "unavailable" : "complete" } });
    expect(result.rows).toEqual([]);
  });

  it("refuses invalid order timestamps and duplicate page identity", async () => {
    fixture.state.rows.orders = [order("invalid", { created_at: "invalid" })];
    expect(await load()).toMatchObject({ state: "unavailable", reason: "invalid_order_timestamp" });
    fixture.state.rows.orders = [order("duplicate"), order("duplicate")];
    expect(await load()).toMatchObject({ state: "unavailable", reason: "orders_read_incomplete" });
  });
});
