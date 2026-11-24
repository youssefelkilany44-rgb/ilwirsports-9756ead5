import { describe, it, expect } from "vitest";
import {
  malaysiaWeekWindows,
  summarizeBrainFinance,
  type BrainOrder,
} from "@/lib/store-brain-finance";
import type { StoreAnalyticsPayment, StoreAnalyticsRefund } from "@/lib/store-analytics-revenue";
const order = (id: string, patch: Partial<BrainOrder> = {}): BrainOrder => ({
  id,
  status: "paid",
  total_cents: 10000,
  created_at: "2026-11-23T00:00:00Z",
  payment_mode: "live",
  currency: "MYR",
  user_id: "account-a",
  ...patch,
});
const payment = (o: BrainOrder): StoreAnalyticsPayment => ({
  id: "pay-" + o.id,
  order_id: o.id!,
  status: o.status === "refunded" ? "refunded" : "succeeded",
  amount_cents: o.total_cents,
  created_at: o.created_at,
});
describe("Store Brain reconciled order cohort", () => {
  it("uses Malaysia Monday and equal elapsed previous-week window", () => {
    expect(malaysiaWeekWindows(0, new Date("2026-11-24T12:00:00Z"))).toMatchObject({
      start: "2026-11-22T16:00:00.000Z",
      end: "2026-11-24T12:00:00.000Z",
      previousStart: "2026-11-15T16:00:00.000Z",
      previousEnd: "2026-11-17T12:00:00.000Z",
    });
  });
  it("reconciles paid, partial and fully refunded cohorts, excludes sandbox/free, separates currency", () => {
    const a = order("a"),
      b = order("b"),
      c = order("c", { status: "refunded", user_id: "account-b" }),
      d = order("d", { currency: "USD", user_id: null }),
      prior = order("p");
    const refunds: StoreAnalyticsRefund[] = [
      {
        id: "r1",
        order_id: "a",
        amount_cents: 2000,
        status: "refunded",
        provider_ref: "provider1",
      },
      {
        id: "r2",
        order_id: "c",
        amount_cents: 10000,
        status: "refunded",
        provider_ref: "provider2",
      },
    ];
    const r = summarizeBrainFinance(
      [
        a,
        b,
        c,
        d,
        order("test", { payment_mode: "sandbox" }),
        order("free", { payment_mode: "free" }),
      ],
      [prior],
      refunds,
      [a, b, c, d, prior].map(payment),
    );
    expect(r[0]).toMatchObject({
      currency: "MYR",
      grossCents: 30000,
      refundCents: 12000,
      netCents: 18000,
      previousNetCents: 10000,
      paidOrders: 3,
      aovCents: 10000,
      repeatAccountBuyers: 1,
      accountBuyers: 1,
      returningAccountBuyers: 1,
      returningRate: 1,
      state: "reconciled",
    });
    expect(r[1]).toMatchObject({ currency: "USD", netCents: 10000, returningRate: null });
  });
  it("does not turn missing capture or invalid refund into zero", () => {
    const a = order("a");
    expect(summarizeBrainFinance([a], [], [], [])[0]).toMatchObject({
      state: "unavailable",
      grossCents: null,
      netCents: null,
      returningRate: null,
    });
    expect(
      summarizeBrainFinance(
        [a],
        [],
        [{ id: "r", order_id: "a", amount_cents: 2000, status: "refunded", provider_ref: null }],
        [payment(a)],
      )[0],
    ).toMatchObject({ state: "unavailable", netCents: null });
    expect(summarizeBrainFinance([], [], [], [])[0]).toMatchObject({
      state: "reconciled",
      netCents: 0,
      aovCents: null,
      returningRate: null,
    });
  });
});
