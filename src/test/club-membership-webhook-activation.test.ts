import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * Defect A — club HitPay membership auto-activation.
 *
 * Club-fee payment requests carry reference_number = club_memberships.id (a
 * bare UUID, no mem_ prefix, no recurring_billing_id). The webhook had no
 * branch for them: deliveries fell into the store-order path, the orders
 * lookup missed, the handler answered 500 forever, and memberships sat at
 * pending_payment until the member hit the return page or an admin approved
 * manually.
 *
 * Canonical fix (source: src/routes/api.public.webhooks.hitpay.ts):
 * an authoritative webhook branch looks the club_memberships row up FIRST,
 * binds provider reference + amount, and activates through the same
 * pending_payment → active compare-and-set the return page uses, so
 * webhook-before-return and return-before-webhook are both safe.
 */
const SRC = readFileSync("src/routes/api.public.webhooks.hitpay.ts", "utf8");

describe("club membership webhook auto-activation branch", () => {
  it("looks up club_memberships before the store-order path", () => {
    const branchIdx = SRC.indexOf("Club-membership branch");
    const storePathIdx = SRC.indexOf('payment_ledger_unavailable');
    expect(branchIdx).toBeGreaterThan(-1);
    expect(storePathIdx).toBeGreaterThan(branchIdx);
    expect(SRC).toContain('.from("club_memberships")');
  });

  it("verifies HMAC before the club branch runs", () => {
    const hmacIdx = SRC.indexOf("const bodyOk = verifyHmac(payload, candidate.value);");
    const branchIdx = SRC.indexOf("Club-membership branch");
    expect(hmacIdx).toBeGreaterThan(-1);
    expect(branchIdx).toBeGreaterThan(hmacIdx);
  });

  it("never auto-activates the manual DuitNow rail", () => {
    const branch = SRC.slice(SRC.indexOf("Club-membership branch"));
    expect(branch).toContain('club.payment_method !== "hitpay"');
    expect(branch).toContain("admin review only");
  });

  it("binds the exact persisted provider reference (negative control)", () => {
    const branch = SRC.slice(SRC.indexOf("Club-membership branch"));
    expect(branch).toContain("club_membership_reference_unverified");
  });

  it("verifies amount/currency against the server snapshot (negative control)", () => {
    const branch = SRC.slice(SRC.indexOf("Club-membership branch"));
    expect(branch).toContain("verifyProviderAmount(payload, {");
    expect(branch).toContain("club_membership_");
  });

  it("activates through a pending_payment compare-and-set (exactly-once)", () => {
    const branch = SRC.slice(SRC.indexOf("Club-membership branch"));
    expect(branch).toContain('.eq("status", "pending_payment")');
    expect(branch).toContain('status: "active"');
  });

  it("acks an already-active row without rerunning side effects (duplicate/return-race)", () => {
    const branch = SRC.slice(SRC.indexOf("Club-membership branch"));
    expect(branch).toContain('club.status === "active"');
    expect(branch).toContain("club_membership_already_active");
  });

  it("leaves failed/pending deliveries at pending_payment for retry or admin reject", () => {
    const branch = SRC.slice(SRC.indexOf("Club-membership branch"));
    expect(branch).toContain("club_membership_not_paid");
  });

  it("adds the payer to the club roster on activation", () => {
    const branch = SRC.slice(SRC.indexOf("Club-membership branch"));
    expect(branch).toContain('.from("club_members")');
    expect(branch).toContain("onConflict");
  });

  it("keeps the return-page authority intact alongside the webhook", () => {
    const fees = readFileSync("src/lib/club-fees.functions.ts", "utf8");
    expect(fees).toContain("verifyClubMembershipPayment");
    expect(fees).toContain("verifyProviderAmount");
  });

  it("UUID-gates the club branch so free-form store references skip its query", () => {
    const src = readFileSync("src/routes/api.public.webhooks.hitpay.ts", "utf8");
    // Store order ids are free-form text (e.g. ord_money_1); against a
    // uuid-typed id column they would only raise invalid-input, and against
    // schemas without the table they would fail a lookup the store path
    // must survive. The gate keeps both failures from ever happening.
    expect(src).toContain("UUID_RE.test(orderId)");
    expect(src).toMatch(/if \(orderId && UUID_RE\.test\(orderId\)\)/);
  });
});
