/**
 * Spec 018 Lane P — payments / store / membership regression coverage.
 *
 * D-095 (T001): a digital free claim sends no address; the server schema accepts
 *   `null`/omitted shipping, while a physical claim without a real address still
 *   fails the FR-D03 guard.
 * D-275 (T002): the receipt breakdown reads ONLY real `orders` columns (never the
 *   non-existent `discount_cents`) and maps Subtotal / Discount / Shipping; a
 *   read error is logged with the order id and yields an empty breakdown.
 * D-276 (T003): a paid order whose only payment row is still pending yields
 *   `store_paid_payment_not_captured` (no receipt); a captured payment resolves.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => (typeof fn === "function" ? fn : vi.fn().mockResolvedValue({})),
  createServerFn: () => {
    const chain: any = {
      middleware: () => chain,
      inputValidator: () => chain,
      validator: () => chain,
      handler: () => vi.fn(),
    };
    return chain;
  },
}));

// store-paid-delivery.server imports this at module load; stub it so the module
// (and its real guest-account.server dependency, used for T002) loads cleanly.
vi.mock("@/lib/email/send.server", () => ({
  sendTransactionalEmailServer: vi.fn().mockResolvedValue({ sent: true, messageId: "x" }),
}));

import {
  ClaimFreeSchema,
  freeLineNeedsShipping,
  hasShippingAddress,
} from "@/lib/store/free-claim.functions";
import { fetchOrderBreakdownForTest } from "@/lib/guest-account.server";
import { resolvePaidOrder } from "@/lib/store-paid-delivery.server";

const PRODUCT_ID = "11111111-1111-1111-1111-111111111111";
const VARIANT_ID = "22222222-2222-2222-2222-222222222222";

describe("T001 D-095 — free claim shipping", () => {
  it("accepts shipping: null and an omitted shipping for a digital claim", () => {
    expect(ClaimFreeSchema.parse({ product_id: PRODUCT_ID, variant_id: VARIANT_ID, shipping: null }).shipping).toBeNull();
    expect(ClaimFreeSchema.parse({ product_id: PRODUCT_ID, variant_id: VARIANT_ID }).shipping).toBeUndefined();
  });

  it("still fails a physical claim with no address (FR-D03 guard)", () => {
    expect(freeLineNeedsShipping("physical")).toBe(true);
    expect(freeLineNeedsShipping("digital_download")).toBe(false);
    expect(freeLineNeedsShipping("external_link")).toBe(false);
    // The handler rejects when `freeLineNeedsShipping && !hasShippingAddress`.
    expect(hasShippingAddress(null)).toBe(false);
    expect(hasShippingAddress({})).toBe(false);
    expect(
      hasShippingAddress({ name: "Aina", address: "12 Jalan Sukan", city: "KL", postcode: "50000" }),
    ).toBe(true);
  });
});

function breakdownDb(row: Record<string, unknown> | null, error: unknown = null) {
  // Typed arg so `mock.calls` keeps the selected-column list for T002's assertion.
  const select = vi.fn((_columns: string) => ({
    eq: () => ({ maybeSingle: async () => ({ data: row, error }) }),
  }));
  return { from: vi.fn(() => ({ select })), __select: select };
}

describe("T002 D-275 — receipt breakdown columns", () => {
  it("maps Subtotal / Discount / Shipping from real columns only", async () => {
    const db = breakdownDb({ subtotal_cents: 12900, shipping_cents: 1000, total_cents: 11900 });
    const out = await fetchOrderBreakdownForTest(db as any, "order-1", "MYR");
    expect(out).toEqual({
      subtotalFormatted: "MYR 129.00",
      shippingFormatted: "MYR 10.00",
      discountFormatted: "-MYR 20.00",
    });
    const cols = String(db.__select.mock.calls[0]?.[0] ?? "");
    expect(cols).not.toContain("discount_cents");
    expect(cols).toContain("subtotal_cents");
    expect(cols).toContain("shipping_cents");
    expect(cols).toContain("total_cents");
  });

  it("logs the order id and returns {} when the breakdown read fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const db = breakdownDb(null, {
      code: "42703",
      message: "column orders.discount_cents does not exist",
    });
    const out = await fetchOrderBreakdownForTest(db as any, "order-xyz", "MYR");
    expect(out).toEqual({});
    expect(spy).toHaveBeenCalled();
    expect(JSON.stringify(spy.mock.calls)).toContain("order-xyz");
    spy.mockRestore();
  });
});

type Row = Record<string, any>;

function fakeDb(opts: { order: Row; payments: Row[]; attempt?: Row | null }) {
  return {
    from(table: string) {
      const filters: Array<(r: Row) => boolean> = [];
      const rowsFor = (): Row[] =>
        table === "orders"
          ? [opts.order]
          : table === "payments"
            ? opts.payments
            : table === "store_payment_attempts"
              ? opts.attempt
                ? [opts.attempt]
                : []
              : [];
      const apply = (limit: number) =>
        rowsFor()
          .filter((r) => filters.every((f) => f(r)))
          .slice(0, limit);
      const builder: any = {
        select: () => builder,
        eq: (col: string, val: unknown) => {
          filters.push((r) => r[col] === val);
          return builder;
        },
        in: (col: string, vals: unknown[]) => {
          filters.push((r) => (vals as unknown[]).includes(r[col]));
          return builder;
        },
        limit: (n: number) => Promise.resolve({ data: apply(n), error: null }),
        maybeSingle: () => Promise.resolve({ data: apply(1)[0] ?? null, error: null }),
      };
      return builder;
    },
  } as any;
}

function paidOrder(overrides: Row = {}): Row {
  return {
    id: "order-1",
    status: "paid",
    user_id: null,
    guest_email: null,
    guest_token: null,
    guest_expires_at: null,
    shipping_name: "Captain",
    total_cents: 7900,
    currency: "MYR",
    payment_mode: "sandbox",
    commerce_quote: { quote_hash: "quote-1", grand_total_cents: 7900, currency: "MYR" },
    ...overrides,
  };
}

function hitpayPayment(overrides: Row = {}): Row {
  return {
    id: "payment-1",
    order_id: "order-1",
    provider: "hitpay",
    provider_ref: "hitpay-ref-1",
    amount_cents: 7900,
    currency: "MYR",
    status: "succeeded",
    ...overrides,
  };
}

const READY_ATTEMPT: Row = {
  order_id: "order-1",
  mode: "sandbox",
  state: "ready",
  provider_ref: "hitpay-ref-1",
  payment_id: "payment-1",
  quote_hash: "quote-1",
};

describe("T003 D-276 — paid order whose payment is not captured", () => {
  it("a paid order whose only payment is pending yields store_paid_payment_not_captured", async () => {
    const db = fakeDb({ order: paidOrder(), payments: [hitpayPayment({ status: "pending" })] });
    await expect(resolvePaidOrder(db, "order-1")).rejects.toThrow(
      "store_paid_payment_not_captured",
    );
  });

  it("a paid order whose only payment is pending_review also yields not_captured", async () => {
    const db = fakeDb({ order: paidOrder(), payments: [hitpayPayment({ status: "pending_review" })] });
    await expect(resolvePaidOrder(db, "order-1")).rejects.toThrow(
      "store_paid_payment_not_captured",
    );
  });

  it("negative control — a captured payment still resolves", async () => {
    const db = fakeDb({
      order: paidOrder(),
      payments: [hitpayPayment({ status: "succeeded" })],
      attempt: READY_ATTEMPT,
    });
    const resolved = await resolvePaidOrder(db, "order-1");
    expect(resolved.payment.id).toBe("payment-1");
    expect(resolved.order.id).toBe("order-1");
  });
});

describe("Lane P — source pins for the UI fixes", () => {
  const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

  it("PerkGate shows the real price, a tier anchor, and no duplicated brand", () => {
    const src = read("src/components/feature/PerkGate.tsx");
    expect(src).toContain("MEMBERSHIP_PRICING[need].monthly");
    expect(src).toContain("hash={need}");
    expect(src).toContain('need === "plus" ? TIER_LABEL[need]');
    expect(src).not.toContain("Unlock with ILWIR {TIER_LABEL[need]}");
  });

  it("EarlyAccessGate links to the tier anchor with a real price", () => {
    const src = read("src/components/membership/EarlyAccessGate.tsx");
    expect(src).toContain('requiredTierFor("store.earlyAccess48h")');
    expect(src).toContain("hash={need}");
  });

  it("membership checkout failure hides the overlay, logs raw, and never renders the raw error", () => {
    const src = read("src/routes/membership.tsx");
    expect(src).toContain("setHandoff(null)");
    expect(src).toContain('console.error("[membership] checkout failed"');
    expect(src).toContain('t("membership.checkoutUnavailable")');
    // The checkout catch no longer surfaces the raw provider/config message.
    expect(src).not.toContain("Checkout couldn't start — please try again");
    expect(src).not.toContain("toast.error(e?.message ?? \"Couldn't start checkout\")");
  });

  it("checkout success distinguishes awaiting vs confirming by attempt", () => {
    const src = read("src/routes/checkout.success.tsx");
    expect(src).toContain("hasPaymentAttempt");
    expect(src).toContain("order.awaitingPayment");
  });
});
