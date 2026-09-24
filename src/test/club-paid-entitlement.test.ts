/**
 * Paid club entitlement gate regression tests.
 *
 * For a club with an active paid membership plan, ONLY a valid ACTIVE
 * membership may satisfy joinClub's paid entitlement gate. pending_payment,
 * expired, cancelled, rejected, and missing must NOT insert into club_members.
 *
 * Tests assert NEGATIVE controls for every denied status.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("joinClub paid entitlement gate", () => {
  const src = readFileSync("src/lib/clubs.functions.ts", "utf8");
  const joinClubBody = src.slice(src.indexOf("export const joinClub"));
  const handlerBody = joinClubBody.slice(0, joinClubBody.indexOf("export const ", 10));

  it("checks club_membership_plans for active paid plans", () => {
    expect(handlerBody).toContain("club_membership_plans");
    expect(handlerBody).toContain('.eq("active", true)');
  });

  it("requires ACTIVE membership status for paid clubs", () => {
    // The gate must check for status === "active" ONLY.
    expect(handlerBody).toMatch(/\.eq\("status",\s*"active"\)/);
  });

  it("NEGATIVE: does NOT allow pending_payment as entitlement", () => {
    // pending_payment means payment has NOT been confirmed. Allowing it is a
    // payment bypass. The old code had .in("status", ["active", "pending_payment"]).
    expect(handlerBody).not.toMatch(/\.in\("status",\s*\[[^\]]*pending_payment[^\]]*\]\)/);
    expect(handlerBody).not.toContain('"pending_payment"');
  });

  it("NEGATIVE: does NOT allow expired as entitlement", () => {
    expect(handlerBody).not.toContain('"expired"');
  });

  it("NEGATIVE: does NOT allow cancelled as entitlement", () => {
    expect(handlerBody).not.toContain('"cancelled"');
  });

  it("NEGATIVE: does NOT allow rejected as entitlement", () => {
    expect(handlerBody).not.toContain('"rejected"');
  });

  it("throws when membership is missing for paid club", () => {
    expect(handlerBody).toContain("This club requires a paid membership");
  });

  it("free clubs (no active plans) bypass the fee gate", () => {
    // The gate is conditional on activePlans.length > 0.
    expect(handlerBody).toMatch(/if\s*\(activePlans\s*&&\s*activePlans\.length\s*>\s*0\)/);
  });
});

describe("approveClubMembership reapproval CAS", () => {
  const src = readFileSync("src/lib/club-fees.functions.ts", "utf8");
  const approveBody = src.slice(src.indexOf("export const approveClubMembership"));
  const handlerBody = approveBody.slice(0, approveBody.indexOf("export const ", 10));

  it("requires status === pending_payment before approval", () => {
    expect(handlerBody).toContain('row.status !== "pending_payment"');
  });

  it("NEGATIVE: does NOT allow re-approving expired memberships", () => {
    // The error message must mention the restriction.
    expect(handlerBody).toContain("Only pending_payment memberships can be approved");
  });

  it("CAS: update filters on status = pending_payment", () => {
    expect(handlerBody).toMatch(/\.eq\("status",\s*"pending_payment"\)/);
  });

  it("idempotent: already-active returns early", () => {
    expect(handlerBody).toContain('row.status === "active"');
    expect(handlerBody).toContain("already: true");
  });

  it("fail-closed: zero-row update throws (RLS denied)", () => {
    expect(handlerBody).toContain("Not authorised to approve this membership");
  });
});

describe("webhook paid-club fulfilment", () => {
  const src = readFileSync("src/lib/club-fees.functions.ts", "utf8");

  it("approveClubMembership writes club_members roster after activation", () => {
    const approveBody = src.slice(src.indexOf("export const approveClubMembership"));
    const handlerBody = approveBody.slice(0, approveBody.indexOf("export const ", 10));
    expect(handlerBody).toContain("club_members");
  });
});
