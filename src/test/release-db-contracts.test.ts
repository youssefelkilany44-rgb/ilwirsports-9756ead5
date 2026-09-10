import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const sql = readFileSync("supabase/drafts/release-0910/20260910_signed_action_consumption_outcomes.DRAFT.sql", "utf8");
const signed = readFileSync("src/lib/signed-action.server.ts", "utf8");

describe("release DB contracts", () => {
  it("keeps the signed-action proposal unapplied and service-role-only", () => {
    expect(sql).toContain("NOT_APPLIED");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("REVOKE ALL ON TABLE public.signed_action_consumptions FROM PUBLIC, anon, authenticated");
    expect(sql).toContain("GRANT SELECT, INSERT, UPDATE ON TABLE public.signed_action_consumptions TO service_role");
    expect(sql).toContain("outcome IN ('claimed', 'completed', 'failed')");
  });

  it("records claim, failed, and completed outcomes in source", () => {
    expect(signed).toContain('outcome: "claimed"');
    expect(signed).toContain('outcome: "failed"');
    expect(signed).toContain('outcome: "completed"');
    expect(signed).toContain("CONSUMED_FAILED");
    expect(signed).toContain('.in("status", ["joined", "attended"])');
    expect(signed).toContain('.eq("moderation_status", "active")');
  });
});
