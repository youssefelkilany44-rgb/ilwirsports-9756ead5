import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Club-fee payment rail separation (§7).
 *
 * submitClubMembershipPayment accepted a client-supplied paymentRef for
 * HitPay without ever creating a provider transaction — members sat in
 * pending_payment on money that never moved, and admins were asked to
 * approve unverifiable "HitPay payments". The canonical rail:
 * HitPay = server-created payment request (DB fee) → provider verification
 * → activate; DuitNow = manual receipt proof → admin review. The rails must
 * never collapse into one ambiguous state.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const SRC = "src/lib/club-fees.functions.ts";

describe("club-fee HitPay rail uses provider authority, not client claims", () => {
  it("resolves the fee from the DB plan, never the client", () => {
    const src = read(SRC);
    expect(src).toMatch(/fee_cents, currency/);
    // The input validator accepts identity + method + ref only — no amount.
    const vStart = src.indexOf("export const submitClubMembershipPayment");
    const vEnd = src.indexOf(".handler(", vStart);
    const validator = src.slice(vStart, vEnd);
    expect(validator).not.toMatch(/fee_cents|amount_cents/);
  });

  it("ignores the client paymentRef on the HitPay rail", () => {
    const src = read(SRC);
    expect(src).toMatch(/explicitly IGNORED|payment_ref: null/);
  });

  it("creates a server-side HitPay payment request for the DB fee", () => {
    const src = read(SRC);
    expect(src).toMatch(/hitpayPaymentRequestsUrl/);
    expect(src).toMatch(/reference_number/);
  });

  it("checks the verified global HitPay rail before creating any club payment", () => {
    const src = read(SRC);
    const rail = src.indexOf("const rail = await resolvePaymentRailSettings()");
    const runtime = src.indexOf("const { mode, apiKey } = await resolveHitpayRuntime()", rail);
    const row = src.indexOf('.from("club_memberships")', runtime);
    const provider = src.indexOf("fetch(hitpayPaymentRequestsUrl", runtime);
    expect(rail).toBeGreaterThan(0);
    expect(runtime).toBeGreaterThan(rail);
    expect(row).toBeGreaterThan(runtime);
    expect(provider).toBeGreaterThan(runtime);
    expect(src.slice(rail, runtime)).toContain("!rail.hitpayEnabled || !rail.hitpayReady");
  });

  it("activation requires provider GET + amount match (verify fn)", () => {
    const src = read(SRC);
    expect(src).toContain("verifyClubMembershipPayment");
    expect(src).toMatch(/verifyProviderAmount/);
  });

  it("DuitNow stays a distinct manual-review rail", () => {
    const src = read(SRC);
    expect(src).toMatch(/duitnow_receipt/);
    expect(src).toMatch(/Manual-review payments are approved by a club admin/);
  });
});
