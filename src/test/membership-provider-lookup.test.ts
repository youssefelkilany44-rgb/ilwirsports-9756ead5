/**
 * R172 — membership provider adoption predicates.
 *
 * Creates NO provider object and makes NO network call: these are the pure
 * decision predicates that decide whether a HitPay row may be bound to our
 * intent, whether a missing payment link is recorded rather than discarded, and
 * whether an empty answer from the provider may be read as proven absence.
 *
 * Run: npx vitest run src/test/membership-provider-adoption.test.ts
 *
 * NOTE for the publisher: this imports the server-functions module for its pure
 * exports. If the module graph (createServerFn / supabase client) will not load
 * under vitest, move identifyProviderSubscription and selectProviderCandidate
 * unchanged into src/lib/membership-provider-adoption.ts and re-export them from
 * membership-billing.functions.ts; only this import line changes.
 */
import { describe, expect, it } from "vitest";
import { identifyProviderSubscription, selectProviderCandidate, selectOrphanSubscription } from "@/lib/membership-billing.functions";

const INTENT = "d1469910-26c1-4d8a-9f11-7595c28cde6a";
const OTHER_INTENT = "00000000-0000-4000-8000-000000000000";
const expected = {
  id: INTENT,
  email: "qa-admin@ilwirsports.app",
  amount: 1200,
  currency: "MYR",
  cycle: "monthly",
  mode: "live" as const,
};
const CREATED = "2026-12-14T04:49:27.000Z";
const window = { from: Date.parse(CREATED) - 15 * 60 * 1000, to: Date.parse(CREATED) + 15 * 60 * 1000 };

const row = {
  id: "8cec449d-8c99-4a1b-9c2d-1066972d2c95",
  reference: "mem_" + INTENT,
  customer_email: "qa-admin@ilwirsports.app",
  amount: "12.00",
  currency: "MYR",
  cycle: "monthly",
  status: "scheduled",
  created_at: CREATED,
};

describe("identifyProviderSubscription — record what arrives", () => {
  it("adopts a live row that carries an allowed billing.hit-pay.com link", () => {
    expect(identifyProviderSubscription({ ...row, checkout_url: "https://billing.hit-pay.com/9913f/abc" }, expected))
      .toEqual({ id: row.id, url: "https://billing.hit-pay.com/9913f/abc", needsReview: false });
  });

  it("records a real subscription with no payment link instead of discarding it", () => {
    expect(identifyProviderSubscription({ ...row }, expected))
      .toEqual({ id: row.id, url: null, needsReview: true });
  });
});

describe("identifyProviderSubscription — the check is not loosened", () => {
  it("refuses a link outside the live allowlist", () => {
    expect(() => identifyProviderSubscription({ ...row, checkout_url: "https://evil.example.com/pay" }, expected))
      .toThrow("checkout_url_unverified");
  });

  it("refuses two disagreeing links (API resource url beside the checkout url)", () => {
    expect(() => identifyProviderSubscription({
      ...row,
      checkout_url: "https://billing.hit-pay.com/x",
      url: "https://api.hit-pay.com/v1/recurring-billing/" + row.id,
    }, expected)).toThrow("checkout_url_unverified");
  });

  it("refuses a sandbox link while the mode is live", () => {
    expect(() => identifyProviderSubscription({ ...row, checkout_url: "https://hitpay-billing-sandbox.fly.dev/a/b" }, expected))
      .toThrow("checkout_url_unverified");
  });

  it("refuses a row carrying someone else's reference", () => {
    expect(() => identifyProviderSubscription({ ...row, reference: "mem_" + OTHER_INTENT }, expected))
      .toThrow("provider_binding_unverified");
  });

  it("refuses a row for a different customer email", () => {
    expect(() => identifyProviderSubscription({ ...row, customer_email: "someone@else.com" }, expected))
      .toThrow("provider_binding_unverified");
  });

  it("refuses a row for a different amount", () => {
    expect(() => identifyProviderSubscription({ ...row, amount: "29.00" }, expected))
      .toThrow("provider_binding_unverified");
  });

  it("refuses a non-uuid provider id", () => {
    expect(() => identifyProviderSubscription({ ...row, id: "sub_123" }, expected))
      .toThrow("provider_binding_unverified");
  });

  it("refuses a dead status", () => {
    expect(() => identifyProviderSubscription({ ...row, status: "cancelled" }, expected))
      .toThrow("provider_binding_unverified");
  });
});

describe("selectOrphanSubscription — read before write", () => {
  const orphanRow = { ...row, name: "ILWIR plus" };
  const refs = ["mem_" + INTENT];

  it("adopts the member's own unbound subscription for this plan", () => {
    expect(selectOrphanSubscription([orphanRow], refs, expected, "plus"))
      .toEqual({ kind: "one", identity: { id: row.id, url: null, needsReview: true } });
  });

  it("ignores a reference that is not this member's", () => {
    expect(selectOrphanSubscription([orphanRow], ["mem_" + OTHER_INTENT], expected, "plus")).toEqual({ kind: "none" });
  });

  it("ignores a different plan", () => {
    expect(selectOrphanSubscription([orphanRow], refs, expected, "pro")).toEqual({ kind: "none" });
  });

  it("refuses two candidates", () => {
    // Two of the member's own unbound rows for this plan is ambiguous, and the
    // patch makes ambiguity an explicit "many" rather than an absence.
    expect(selectOrphanSubscription(
      [orphanRow, { ...orphanRow, id: "9cec449d-8c99-4a1b-9c2d-1066972d2c96" }],
      refs, expected, "plus",
    )).toEqual({ kind: "many" });
  });

  it("refuses a row that fails identity", () => {
    expect(() => selectOrphanSubscription([{ ...orphanRow, amount: "29.00" }], refs, expected, "plus"))
      .toThrow("provider_binding_unverified");
  });
});

describe("selectProviderCandidate — identity fallback when the reference filter cannot be trusted", () => {
  it("adopts exactly one unambiguous candidate", () => {
    expect(selectProviderCandidate([{ ...row, reference: undefined }], expected, window))
      .toEqual({ id: row.id, url: null, needsReview: true });
  });

  it("refuses two candidates", () => {
    expect(selectProviderCandidate(
      [{ ...row, reference: undefined }, { ...row, id: "9cec449d-8c99-4a1b-9c2d-1066972d2c96", reference: undefined }],
      expected,
      window,
    )).toBeNull();
  });

  it("refuses a candidate outside the creation window", () => {
    expect(selectProviderCandidate([{ ...row, reference: undefined, created_at: "2026-12-01T00:00:00.000Z" }], expected, window))
      .toBeNull();
  });

  it("refuses a candidate with no readable created_at", () => {
    expect(selectProviderCandidate([{ ...row, reference: undefined, created_at: undefined }], expected, window))
      .toBeNull();
  });
});
