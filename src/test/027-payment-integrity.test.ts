/**
 * 027 US3 (T020): payment-integrity negative controls.
 *
 * The end-to-end webhook CAS, replay and crash-recovery controls already live
 * in `hitpay-webhook-cas-hardening.test.ts` and
 * `hitpay-webhook-crash-recovery.test.ts`. This suite pins the smaller
 * invariants those paths depend on: sandbox is the default, a stored mode is
 * mandatory, a delivery signed in the other mode is identifiable, and money is
 * compared exactly (amount and currency).
 */
import { describe, it, expect } from "vitest";
import {
  hitpayApiBase,
  requireStoredHitpayMode,
  resolveHitpayMode,
  webhookDeliveryMode,
} from "@/lib/hitpay-mode";
import { parseMajorUnitsToCents, verifyProviderAmount } from "@/lib/provider-amount-check";

describe("027 T020 sandbox stays the default", () => {
  it("treats missing, empty and unknown HITPAY_MODE values as sandbox", () => {
    expect(resolveHitpayMode(undefined)).toBe("sandbox");
    expect(resolveHitpayMode("")).toBe("sandbox");
    expect(resolveHitpayMode("staging")).toBe("sandbox");
    expect(resolveHitpayMode(" SANDBOX ")).toBe("sandbox");
    expect(resolveHitpayMode("live")).toBe("live");
  });

  it("points sandbox at the sandbox host and live at the live host", () => {
    expect(hitpayApiBase("sandbox")).toBe("https://api.sandbox.hit-pay.com");
    expect(hitpayApiBase("live")).toBe("https://api.hit-pay.com");
  });
});

describe("027 T020 stored mode is mandatory", () => {
  it("refuses a record with no recorded mode instead of using the ambient one", () => {
    expect(() => requireStoredHitpayMode(null)).toThrow(/mode_unknown/);
    expect(() => requireStoredHitpayMode("")).toThrow(/mode_unknown/);
    expect(() => requireStoredHitpayMode("staging")).toThrow(/mode_unknown/);
  });

  it("accepts only a real recorded environment", () => {
    expect(requireStoredHitpayMode("sandbox")).toBe("sandbox");
    expect(requireStoredHitpayMode(" LIVE ")).toBe("live");
  });
});

describe("027 T020 delivery environment binding", () => {
  it("identifies the mode a delivery was signed in", () => {
    expect(webhookDeliveryMode("HITPAY_LIVE_SALT", "sandbox")).toBe("live");
    expect(webhookDeliveryMode("HITPAY_SANDBOX_WEBHOOK_SALT", "live")).toBe("sandbox");
  });

  it("treats the shared salt as the current mode and unknown names as unknown", () => {
    expect(webhookDeliveryMode("HITPAY_SALT", "live")).toBe("live");
    expect(webhookDeliveryMode("HITPAY_WEBHOOK_SALT", "sandbox")).toBe("sandbox");
    // A suffix from the multi-endpoint rotation is stripped before matching.
    expect(webhookDeliveryMode("HITPAY_LIVE_SALT#2", "sandbox")).toBe("live");
    expect(webhookDeliveryMode("SOME_OTHER_SALT", "live")).toBe("unknown");
    expect(webhookDeliveryMode(null, "live")).toBe("unknown");
  });
});

describe("027 T020 exact money evidence", () => {
  const order = { total_cents: 3000, currency: "MYR" };

  it("accepts only the exact amount in the order currency", () => {
    expect(verifyProviderAmount({ amount: "30.00", currency: "MYR" }, order)).toMatchObject({
      state: "match",
    });
  });

  it("refuses a short or over payment, a different currency and a non-positive amount", () => {
    expect(verifyProviderAmount({ amount: "29.99", currency: "MYR" }, order)).toMatchObject({
      state: "mismatch",
    });
    expect(verifyProviderAmount({ amount: "30.01", currency: "MYR" }, order)).toMatchObject({
      state: "mismatch",
    });
    expect(verifyProviderAmount({ amount: "30.00", currency: "USD" }, order)).toMatchObject({
      state: "mismatch",
    });
    expect(verifyProviderAmount({ amount: "0.00", currency: "MYR" }, order)).toMatchObject({
      state: "mismatch",
    });
  });

  it("reports absent evidence instead of guessing", () => {
    expect(verifyProviderAmount({ amount: "", currency: "MYR" }, order)).toMatchObject({
      state: "absent",
    });
    expect(verifyProviderAmount({ amount: "30.00" }, order)).toMatchObject({
      state: "absent",
    });
  });

  it("never turns a non-money string into cents", () => {
    expect(parseMajorUnitsToCents("30.00")).toBe(3000);
    expect(parseMajorUnitsToCents("30.005")).toBeNull();
    expect(parseMajorUnitsToCents("RM 30")).toBeNull();
    expect(parseMajorUnitsToCents("-1.00")).toBeNull();
  });
});
