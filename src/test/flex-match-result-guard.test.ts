import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * flex_match_results must have a BEFORE UPDATE guard trigger (like flex_matches)
 * so a losing participant cannot tamper with a finalized result. Static guard on
 * the migration; the SQL rules mirror confirmFlexResult / disputeFlexResult /
 * organizerResolveDispute exactly, so no legitimate flow breaks.
 */
const sql = readFileSync(
  "supabase/migrations/20260823150500_guard_flex_match_result_update.sql",
  "utf8",
);

describe("flex_match_results update guard", () => {
  it("installs a BEFORE UPDATE trigger backed by a SECURITY DEFINER function", () => {
    expect(sql).toContain("FUNCTION public.guard_flex_match_result_update");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toMatch(/BEFORE UPDATE ON public\.flex_match_results/);
  });

  it("lets service_role and season organizer/admin through", () => {
    expect(sql).toContain("auth.role() = 'service_role'");
    expect(sql).toMatch(/organizer_id = actor OR public\.has_role\(actor, 'admin'/);
  });

  it("locks finalized rows and bars the reporter from self-confirming", () => {
    expect(sql).toContain("OLD.status <> 'pending_confirm'");
    expect(sql).toContain("OLD.reported_by = actor");
  });

  it("keeps the reported score and provenance immutable to the opponent", () => {
    expect(sql).toContain("flex_result_score_immutable");
    expect(sql).toMatch(/reported_by IS DISTINCT FROM OLD\.reported_by/);
  });

  it("only permits confirmed / disputed transitions for a participant", () => {
    expect(sql).toContain("NEW.status = 'confirmed'");
    expect(sql).toContain("NEW.status = 'disputed'");
    expect(sql).toContain("flex_result_invalid_transition");
  });
});
