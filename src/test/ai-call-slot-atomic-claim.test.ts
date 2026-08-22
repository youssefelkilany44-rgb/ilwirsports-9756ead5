import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * The Bland AI-call caps (per-player / per-session) must be enforced atomically:
 * the count check + attempt insert run under a per-session advisory lock so the
 * host "Call now" path and the cron can't both slip past the cap and place
 * (paid) calls over the limit.
 */
const sql = readFileSync(
  "supabase/migrations/20260823154000_ai_call_slot_atomic_claim.sql",
  "utf8",
);
const src = readFileSync("src/lib/bland-calls.functions.ts", "utf8");

describe("AI call slot — atomic claim", () => {
  it("serializes claims per session with an advisory xact lock", () => {
    expect(sql).toContain("FUNCTION public.claim_ai_call_slot");
    expect(sql).toContain("pg_advisory_xact_lock(hashtext('ai_call:' || _session_id::text))");
  });

  it("re-checks both caps then inserts inside the lock", () => {
    expect(sql).toContain("_player_count >= _max_tries");
    expect(sql).toContain("_session_count >= _max_session");
    expect(sql).toMatch(/INSERT INTO public\.session_call_attempts[\s\S]*RETURNING id INTO _id/);
  });

  it("is service_role only (server-trusted caps)", () => {
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.claim_ai_call_slot[\s\S]*FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.claim_ai_call_slot[\s\S]*TO service_role/);
  });

  it("runPlaceConfirmCall reserves the slot via the RPC, not a raw insert", () => {
    expect(src).toContain('claim_ai_call_slot"');
    expect(src).toContain("_max_session: MAX_CALLS_PER_SESSION");
    // the old non-atomic insert path must be gone
    expect(src).not.toMatch(/\.from\("session_call_attempts"\)\s*\.insert\(\{\s*session_id,/);
  });
});
