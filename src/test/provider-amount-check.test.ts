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

describe("what it must NOT refuse", () => {
  it("proceeds when the payload carries no amount at all", () => {
    // Some topics legitimately omit it. Refusing to fulfil a genuine payment
    // over a missing field would be a worse bug than the one being closed.
    const verdict = verifyProviderAmount({ status: "completed" }, order);
    expect(verdict.state).toBe("absent");
  });

  it("proceeds — but says so — when the currency matches and the amount is unreadable", () => {
    const verdict = verifyProviderAmount(paid({ amount: "RM212.63" }), order);
    if (verdict.state !== "absent") throw new Error(`expected absent, got ${verdict.state}`);
    expect(verdict.detail).toContain("could not be read");
  });

  it("still refuses on a bad currency even when the amount is unreadable", () => {
    // NEGATIVE CONTROL for the rule above: "unreadable" must not become a way
    // past the currency check.
    expect(verifyProviderAmount(paid({ amount: "??", currency: "SGD" }), order).state).toBe("mismatch");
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
    // 200 on purpose: a redelivery carries the same figures, so a 5xx would
    // repeat the mismatch forever instead of surfacing it once.
    expect(src).toContain('action: "webhook_amount_mismatch"');
    expect(src).toContain("Amount mismatch");
    const block = src.slice(src.indexOf('action: "webhook_amount_mismatch"'));
    expect(block.slice(0, 1200)).toContain("status: 200");
  });

  it("records the unverifiable case instead of passing over it in silence", () => {
    expect(src).toContain('action: "webhook_amount_unverified"');
  });
});
