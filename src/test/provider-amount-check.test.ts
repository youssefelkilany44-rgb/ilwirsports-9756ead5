import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { verifyProviderAmount, parseMajorUnitsToCents } from "@/lib/provider-amount-check";

/**
 * The webhook marked orders `paid` on a verified signature and a "completed"
 * status and never compared the sum. A signature proves the message came from
 * the merchant account; it says nothing about how much was collected.
 */

const order = { total_cents: 21263, currency: "MYR" };
const paid = (over: Record<string, string> = {}) => ({
  status: "completed",
  amount: "212.63",
  currency: "MYR",
  reference_number: "o1",
  ...over,
});

describe("reading the provider's amount", () => {
  it("converts major units to exact cents", () => {
    expect(parseMajorUnitsToCents("212.63")).toBe(21263);
    expect(parseMajorUnitsToCents("79")).toBe(7900);
    expect(parseMajorUnitsToCents("0.05")).toBe(5);
    expect(parseMajorUnitsToCents("10.5")).toBe(1050);
  });

  it("never guesses at something that is not a money literal", () => {
    // Reported as unreadable rather than coerced. `Number("RM 212.63")` is NaN
    // and `parseFloat` would happily return 212 from "212.63.99".
    for (const raw of ["", " ", "RM212.63", "1,212.63", "2.126e2", "abc", "-5.00", "1.234", null, undefined]) {
      expect(parseMajorUnitsToCents(raw as any), String(raw)).toBeNull();
    }
  });

  it("does not lose a cent to floating point", () => {
    // 0.1 + 0.2 arithmetic is exactly how a money check quietly stops matching.
    expect(parseMajorUnitsToCents("1.10")).toBe(110);
    expect(parseMajorUnitsToCents("70.07")).toBe(7007);
    expect(parseMajorUnitsToCents("8.29")).toBe(829);
  });
});

describe("what the webhook is allowed to fulfil", () => {
  it("accepts an exact match", () => {
    const verdict = verifyProviderAmount(paid(), order);
    expect(verdict.state).toBe("match");
  });

  it("refuses a short payment", () => {
    const verdict = verifyProviderAmount(paid({ amount: "12.63" }), order);
    if (verdict.state !== "mismatch") throw new Error(`expected mismatch, got ${verdict.state}`);
    expect(verdict.detail).toContain("212.63");
    expect(verdict.detail).toContain("12.63");
  });

  it("refuses an overpayment too — it is still not this order", () => {
    expect(verifyProviderAmount(paid({ amount: "999.00" }), order).state).toBe("mismatch");
  });

  it("refuses a different currency even when the number matches", () => {
    // MYR 212.63 and SGD 212.63 are not the same money.
    const verdict = verifyProviderAmount(paid({ currency: "SGD" }), order);
    if (verdict.state !== "mismatch") throw new Error(`expected mismatch, got ${verdict.state}`);
    expect(verdict.detail).toContain("SGD");
  });

  it("compares currency case-insensitively", () => {
    expect(verifyProviderAmount(paid({ currency: "myr" }), order).state).toBe("match");
  });

  it("refuses when the ORDER has nothing to compare against", () => {
    // A missing total is a data problem worth naming, not a reason to call
    // the payment good.
    expect(verifyProviderAmount(paid(), { total_cents: null, currency: "MYR" }).state).toBe("mismatch");
    expect(verifyProviderAmount(paid(), { total_cents: 21263, currency: null }).state).toBe("mismatch");
  });
});

describe("what requires reconciliation", () => {
  it("reports absent when the payload carries no amount at all", () => {
    // A missing amount is not proof of payment. The route must leave the order
    // and payment ledger untouched while an operator reconciles the delivery.
    const verdict = verifyProviderAmount({ status: "completed" }, order);
    expect(verdict.state).toBe("absent");
  });

  it("reports absent when the amount is unreadable, even when currency matches", () => {
    const verdict = verifyProviderAmount(paid({ amount: "RM212.63" }), order);
    if (verdict.state !== "absent") throw new Error(`expected absent, got ${verdict.state}`);
    expect(verdict.detail).toContain("could not be read");
  });

  it("reports absent when currency is missing, even when amount matches", () => {
    expect(verifyProviderAmount(paid({ currency: "" }), order).state).toBe("absent");
  });

  it("reports absent when both provider money fields are missing", () => {
    const verdict = verifyProviderAmount({ status: "completed" }, order);
    if (verdict.state !== "absent") throw new Error(`expected absent, got ${verdict.state}`);
    expect(verdict.detail).toContain("no currency");
  });

  it("reports absent when amount is unreadable, even if currency is wrong", () => {
    // Missing or malformed money evidence is always unverified; it cannot be
    // upgraded into fulfillment authority by another malformed field.
    expect(verifyProviderAmount(paid({ amount: "??", currency: "SGD" }), order).state).toBe("absent");
  });
});

describe("the webhook actually asks", () => {
  const src = readFileSync("src/routes/api.public.webhooks.hitpay.ts", "utf8");

  it("checks before it writes paid", () => {
    const check = src.indexOf("verifyProviderAmount(payload");
    const write = src.indexOf('.update({ status: "paid" })');
    expect(check).toBeGreaterThan(-1);
    expect(write).toBeGreaterThan(-1);
    expect(check).toBeLessThan(write);
  });

  it("leaves the order pending and records a row rather than failing loudly", () => {
    // 200 on purpose after a durable webhook ledger row: a redelivery carries
    // the same figures, so a 5xx would repeat the mismatch forever.
    expect(src).toContain('action: mismatch ? "webhook_amount_mismatch" : "webhook_amount_unverified"');
    expect(src).toContain("Amount or currency mismatch");
    const block = src.slice(src.indexOf('action: mismatch ? "webhook_amount_mismatch" : "webhook_amount_unverified"'));
    expect(block.slice(0, 1200)).toContain("return acknowledgeReconciliation");
    expect(src).toContain("await logEvent(row, true)");
    expect(src).toContain("new Response(message, { status: 200 })");
  });

  it("records the unverifiable case instead of passing over it in silence", () => {
    expect(src).toContain('action: mismatch ? "webhook_amount_mismatch" : "webhook_amount_unverified"');
  });
});
