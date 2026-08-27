import { describe, it, expect, vi } from "vitest";
import {
  orderPaymentMode,
  isRealMoneyOrder,
  isTestOrder,
  paymentModeBadge,
  checkHitpayReadiness,
  stampOrderPaymentMode,
} from "@/lib/payment-mode";

/**
 * A sandbox order and a live order were byte-identical in the database. These
 * lock the distinction, and in particular the rule that an order with no
 * recorded environment is "unknown" and never quietly "sandbox" — labelling a
 * real customer order a test is the failure that loses the order.
 */

describe("orderPaymentMode", () => {
  it("reads the two real environments", () => {
    expect(orderPaymentMode({ payment_mode: "live" })).toBe("live");
    expect(orderPaymentMode({ payment_mode: "sandbox" })).toBe("sandbox");
  });

  it("normalises case and whitespace", () => {
    expect(orderPaymentMode({ payment_mode: "  LIVE " })).toBe("live");
    expect(orderPaymentMode({ payment_mode: "Sandbox" })).toBe("sandbox");
  });

  it("reports an unrecorded environment as unknown, NOT as a test", () => {
    // The dangerous mislabel: a real order shown as a test gets cancelled.
    expect(orderPaymentMode({ payment_mode: null })).toBe("unknown");
    expect(orderPaymentMode({})).toBe("unknown");
    expect(orderPaymentMode(null)).toBe("unknown");
    expect(orderPaymentMode(undefined)).toBe("unknown");
    expect(isTestOrder({ payment_mode: null })).toBe(false);
  });

  it("treats an unrecognised value as unknown rather than guessing", () => {
    expect(orderPaymentMode({ payment_mode: "production" })).toBe("unknown");
    expect(orderPaymentMode({ payment_mode: "" })).toBe("unknown");
  });

  it("only calls an order real money when it is recorded live", () => {
    expect(isRealMoneyOrder({ payment_mode: "live" })).toBe(true);
    expect(isRealMoneyOrder({ payment_mode: "sandbox" })).toBe(false);
    expect(isRealMoneyOrder({ payment_mode: null })).toBe(false);
  });
});

describe("paymentModeBadge", () => {
  it("makes a test order announce itself", () => {
    const b = paymentModeBadge("sandbox");
    expect(b.prominent).toBe(true);
    expect(b.label).toContain("TEST");
    expect(b.detail.toLowerCase()).toContain("no money");
  });

  it("keeps a live order quiet so the test marker stays visible", () => {
    expect(paymentModeBadge("live").prominent).toBe(false);
  });

  it("flags an unverified order for the operator", () => {
    const b = paymentModeBadge("unknown");
    expect(b.prominent).toBe(true);
    expect(b.label).not.toContain("TEST");
  });

  it("gives every state a distinct label", () => {
    const labels = (["live", "sandbox", "unknown"] as const).map((m) => paymentModeBadge(m).label);
    expect(new Set(labels).size).toBe(3);
  });
});

describe("checkHitpayReadiness", () => {
  it("blocks live when the API key is missing", () => {
    const r = checkHitpayReadiness({ HITPAY_MODE: "live", HITPAY_SALT: "s" });
    expect(r.ready).toBe(false);
    expect(r.blockers.join(" ")).toContain("HITPAY_API_KEY");
  });

  it("blocks live when the webhook salt is missing", () => {
    // Without the salt the webhook cannot verify callbacks, so a customer pays
    // and the order never moves off pending. Worse than checkout failing.
    const r = checkHitpayReadiness({ HITPAY_MODE: "live", HITPAY_API_KEY: "k" });
    expect(r.ready).toBe(false);
    expect(r.blockers.join(" ")).toContain("HITPAY_SALT");
  });

  it("passes when mode, key and salt are all set", () => {
    const r = checkHitpayReadiness({ HITPAY_MODE: "live", HITPAY_API_KEY: "k", HITPAY_SALT: "s" });
    expect(r.ready).toBe(true);
    expect(r.mode).toBe("live");
    expect(r.blockers).toEqual([]);
  });

  it("flags a non-lowercase HITPAY_MODE even though it resolves", () => {
    const r = checkHitpayReadiness({ HITPAY_MODE: "LIVE", HITPAY_API_KEY: "k", HITPAY_SALT: "s" });
    expect(r.mode).toBe("live");
    expect(r.ready).toBe(false);
    expect(r.blockers.join(" ")).toContain("lowercase");
  });

  it("defaults to sandbox when nothing is configured", () => {
    expect(checkHitpayReadiness({}).mode).toBe("sandbox");
  });
});

describe("stampOrderPaymentMode", () => {
  function fakeClient(result: any) {
    const eq = vi.fn().mockResolvedValue(result);
    const update = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ update }));
    return { client: { from }, from, update, eq };
  }

  it("writes the mode onto the order", async () => {
    const f = fakeClient({ error: null });
    const out = await stampOrderPaymentMode(f.client as any, "order-1", "live");
    expect(out.stamped).toBe(true);
    expect(f.from).toHaveBeenCalledWith("orders");
    expect(f.update).toHaveBeenCalledWith({ payment_mode: "live" });
    expect(f.eq).toHaveBeenCalledWith("id", "order-1");
  });

  it("does not throw when the column does not exist yet", async () => {
    // The migration is applied by hand and the deploy can land first. Failing
    // here must never take checkout down to gain a label.
    const f = fakeClient({ error: { code: "42703", message: "column does not exist" } });
    const out = await stampOrderPaymentMode(f.client as any, "order-1", "live");
    expect(out.stamped).toBe(false);
    expect(out.reason).toBe("42703");
  });

  it("swallows a thrown client error", async () => {
    const client = {
      from: () => {
        throw new Error("connection reset");
      },
    };
    const out = await stampOrderPaymentMode(client as any, "order-1", "sandbox");
    expect(out.stamped).toBe(false);
    expect(out.reason).toBe("connection reset");
  });
});
