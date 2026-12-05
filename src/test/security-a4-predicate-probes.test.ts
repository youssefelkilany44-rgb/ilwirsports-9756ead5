import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const mig = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261205180000_security_a4_predicate_probes_v1.sql"),
  "utf8",
);

describe("security A4: predicate probes", () => {
  for (const fn of ["can_read_league_mvp_vote", "can_read_tournament_mvp_vote", "can_chat_in_session", "can_access_session_chat"]) {
    it(`${fn} only answers for the caller or service_role`, () => {
      const start = mig.indexOf(`FUNCTION public.${fn}(`);
      expect(start).toBeGreaterThan(-1);
      const body = mig.slice(start, mig.indexOf("$$;", mig.indexOf("AS $$", start)));
      expect(body).toContain("auth.role() = 'service_role'");
      expect(body).toContain("IS NOT DISTINCT FROM auth.uid()");
    });
  }
  it("keeps grants to authenticated and service_role only", () => {
    expect(mig).not.toMatch(/GRANT EXECUTE[^;]*\bTO\b[^;]*\banon\b/);
  });
});
