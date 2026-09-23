import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * P1-2 — a zero-row membership transition must NEVER create club access.
 *
 * The defect: `verifyClubMembershipPayment` (return page) checked only the
 * UPDATE error. A cancelled/expired/concurrently-transitioned row matches
 * zero rows with NO error, and the code then unconditionally upserted
 * `club_members` — roster access without a paid transition. The webhook club
 * branch had the same shape (zero-row miss fell through silently; a roster
 * upsert error was ignored, leaving paid-but-no-access).
 *
 * Repair (this branch):
 *   * return page: `{ count: "exact" }` on the CAS UPDATE; anything but
 *     exactly 1 activated row throws before the roster write. Roster upsert
 *     failure rolls the membership back to pending_payment (retryable) or
 *     throws reconciliation-required if the rollback itself fails.
 *   * webhook club branch: zero-row miss is a durable, audited 200 with NO
 *     roster write (`club_membership_not_payable`); roster failure rolls
 *     back to pending_payment and answers 500 with the dedupe claim
 *     released so the retry converges (RISK-B).
 *
 * These pin the code shape (the mock-admin seam cannot prove row counts —
 * that proof is the exact-count guard itself plus the disposable-PG lease
 * tests for the sibling recurring path). Each assertion names the unsafe
 * shape it forbids.
 */

const FEES = "src/lib/club-fees.functions.ts";
const fees = () => readFileSync(FEES, "utf8");
const HOOK = "src/routes/api.public.webhooks.hitpay.ts";
const hook = () => readFileSync(HOOK, "utf8");

describe("P1-2 zero-row activation cannot grant roster (return page)", () => {
  it("the CAS update requests an exact row count", () => {
    expect(fees()).toContain('{ count: "exact" }');
  });

  it("anything but exactly one activated row throws before the roster write", () => {
    const src = fees();
    expect(src).toContain("activatedCount");
    expect(src).toMatch(/\(activatedCount \?\? 0\) !== 1/);
    expect(src).toContain("no longer payable");
    // The roster upsert must come AFTER the count gate *within the verify
    // function*: scope the ordering check to the verify block so the
    // earlier approveClubMembership roster write cannot confuse it.
    const verifyIdx = src.indexOf("export const verifyClubMembershipPayment");
    const block = src.slice(verifyIdx, verifyIdx + 12000);
    const gate = block.indexOf("activatedCount ?? 0) !== 1");
    const roster = block.indexOf('.from("club_members")');
    expect(gate).toBeGreaterThan(-1);
    expect(roster).toBeGreaterThan(gate);
  });

  it("roster failure rolls back to pending_payment (never paid-but-no-access)", () => {
    const src = fees();
    expect(src).toContain("rosterErr");
    expect(src).toMatch(/\.update\(\{ status: "pending_payment", started_at: null, expires_at: null \}\)/);
    expect(src).toContain("reconciliation required");
  });

  it("the old unsafe shape is gone: no bare error-only check before roster", () => {
    const src = fees();
    const verifyIdx = src.indexOf("export const verifyClubMembershipPayment");
    const block = src.slice(verifyIdx, verifyIdx + 12000);
    // The old code was `if (upErr) throw ...; await upsert(...)`.
    // The new code must gate on the count between the update and the upsert.
    const upsertIdx = block.indexOf('.from("club_members")');
    const countGateIdx = block.indexOf("activatedCount");
    expect(verifyIdx).toBeGreaterThan(-1);
    expect(countGateIdx).toBeGreaterThan(-1);
    expect(upsertIdx).toBeGreaterThan(countGateIdx);
  });
});

describe("P1-2 zero-row activation cannot grant roster (webhook club branch)", () => {
  it("a zero-row CAS miss is audited and answers 200 with NO roster write", () => {
    const src = hook();
    expect(src).toContain("club_membership_not_payable");
    // The miss branch returns before any club_members touch.
    const missIdx = src.indexOf("club_membership_not_payable");
    const after = src.slice(missIdx, missIdx + 900);
    expect(after).toMatch(/return new Response\("ok"\)/);
  });

  it("roster failure rolls back to pending_payment and retries (RISK-B)", () => {
    const src = hook();
    expect(src).toContain("club_membership_roster_rolled_back");
    expect(src).toContain("club_membership_roster_rollback_failed");
    // The rollback-failure audit names the reconciliation requirement.
    expect(src).toMatch(/roster write failed AND rollback failed \(reconciliation required\)/);
  });

  it("cancelled/expired rows can never be revived by a stale verification", () => {
    const src = hook();
    const branchIdx = src.indexOf("Club-membership branch");
    const branch = src.slice(branchIdx, branchIdx + 12000);
    // Only pending_payment may become active.
    expect(branch).toContain('.eq("status", "pending_payment")');
    // DuitNow still never auto-activates.
    expect(branch).toContain('club.payment_method !== "hitpay"');
    // Non-payable rows are named, not silently skipped.
    expect(branch).toContain("not_payable");
  });
});
