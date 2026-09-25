import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("club manual membership approval", () => {
  const source = readFileSync("src/lib/club-fees.functions.ts", "utf8");
  const body = source.slice(
    source.indexOf("export const approveClubMembership"),
    source.indexOf("export const rejectClubMembership"),
  );

  it("cannot activate a HitPay entry or missing-receipt request manually", () => {
    expect(body).toContain('row.payment_method !== "duitnow_receipt"');
    expect(body).toContain("!row.payment_ref?.trim()");
    expect(body).toContain('row.status !== "pending_payment"');
    expect(body).toContain("row.amount_cents !== plan.fee_cents");
    expect(body).toContain("row.currency !== plan.currency");
  });

  it("binds provider-verified HitPay payment to this exact membership", () => {
    const verification = source.slice(
      source.indexOf("export const verifyClubMembershipPayment"),
      source.indexOf("export const listClubMemberships"),
    );
    expect(verification).toContain("pr.reference_number !== m.id");
  });

  it("does not report activated membership if roster upsert returned an error", () => {
    expect(body).toContain("const { error: rosterErr }");
    expect(body).toContain('status: "pending_payment"');
    expect(body).toContain("Membership access failed; reconciliation required");
  });
});
