import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * Probed against the live database with the anon publishable key, 2026-09-06:
 *
 *   /rest/v1/leagues            -> 200
 *   /rest/v1/league_seasons     -> 401  {"code":"42501", hint: GRANT ... TO anon}
 *   /rest/v1/league_team_players-> 401  (deliberate, migration 20260905030305)
 *
 * The fix has to close the first gap without reopening the third, and without
 * publishing more than `leagues` itself already publishes.
 */
const sql = readFileSync(
  "supabase/migrations/20260906060000_public_read_league_seasons.sql",
  "utf8",
);

describe("public read on league_seasons is scoped, not blanket", () => {
  it("grants anon SELECT and nothing else", () => {
    expect(sql).toContain("GRANT SELECT ON public.league_seasons TO anon;");
    expect(sql).not.toMatch(/GRANT[^;]*\b(INSERT|UPDATE|DELETE|ALL)\b[^;]*TO anon/);
  });

  it("mirrors the parent league's public predicate instead of USING (true)", () => {
    // The seasons policy for signed-in users is a blanket `USING (true)`.
    // Reusing that shape for anon would publish draft seasons of unapproved
    // leagues, including entry_fee_cents.
    const policy = sql.slice(sql.indexOf('CREATE POLICY "seasons public read"'));
    expect(policy).toContain("review_status = 'approved'");
    expect(policy).toContain("l.status <> 'draft'::public.league_status");
    expect(policy).toContain("status <> 'draft'::public.league_season_status");
    expect(policy).not.toMatch(/USING\s*\(\s*true\s*\)/);
  });

  it("NEGATIVE CONTROL: it does not re-open the roster table closed yesterday", () => {
    // league_team_players exposes user_id / shirt_number / position. Its anon
    // SELECT was revoked on 2026-09-05 and this migration must not undo it.
    expect(sql).not.toMatch(/GRANT[^;]*league_team_players[^;]*TO anon/);
    expect(sql).not.toMatch(/CREATE POLICY[\s\S]*ON public\.league_team_players/);
    // and it checks that fact as part of its own verification step
    expect(sql).toContain("anon_can_read_rosters");
  });

  it("reports what becomes public before it changes anything", () => {
    // Anchor on the STATEMENT, not the string: the header comment quotes
    // Postgres's own "GRANT SELECT ON public.league_seasons TO anon" hint, so
    // a naive indexOf lands inside the comment and slices away the section.
    const readOnly = sql.slice(0, sql.indexOf("GRANT SELECT ON public.league_seasons TO anon;"));
    expect(readOnly).toContain("seasons_that_become_public");
    expect(readOnly).toContain("seasons_that_stay_private");
  });

  it("changes no signed-in behaviour", () => {
    // The existing authenticated policies are left in place; only an anon
    // policy is added.
    expect(sql).not.toMatch(/DROP POLICY[^;]*"seasons readable by signed in"/);
    expect(sql).not.toMatch(/DROP POLICY[^;]*"seasons organizer manages"/);
  });
});
