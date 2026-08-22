import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * The referrer milestone grant must be race-proof: concurrent same-referrer
 * redemptions cannot double-grant (grant_membership_days STACKS days and is not
 * _ref-idempotent). Fix = atomic claim via referral_milestone_grants PK
 * (referrer_id, milestone), granting only when the claim row is newly inserted.
 */
const src = readFileSync("src/lib/referral.functions.ts", "utf8");
const sql = readFileSync(
  "supabase/migrations/20260823152000_referral_milestone_grants.sql",
  "utf8",
);

describe("referral milestone — race-proof claim", () => {
  it("migration creates the claim ledger keyed by (referrer_id, milestone)", () => {
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.referral_milestone_grants");
    expect(sql).toContain("PRIMARY KEY (referrer_id, milestone)");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
  });

  it("redeem claims the milestone atomically before granting", () => {
    expect(src).toContain("referral_milestone_grants");
    expect(src).toMatch(/onConflict:\s*"referrer_id,milestone"/);
    expect(src).toContain("ignoreDuplicates: true");
  });

  it("grants only when the claim row was newly inserted", () => {
    // the grant call must be gated on a non-empty claimed result
    expect(src).toMatch(/claimed\.length === 0\) continue;[\s\S]*grant_membership_days/);
  });

  it("iterates every reached milestone (backfills skips), not just the exact count", () => {
    expect(src).toMatch(/filter\(\(m\) => m <= n\)/);
    // the old buggy exact-index lookup must be gone
    expect(src).not.toContain("REFERRER_LADDER[n]");
  });
});
