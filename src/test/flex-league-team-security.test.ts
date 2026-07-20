import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationPath = resolve(
  process.cwd(),
  "supabase/migrations/20260720170000_flex_matches_and_league_team_privacy.sql",
);
const sql = readFileSync(migrationPath, "utf8");

describe("flex match update hardening", () => {
  it("replaces the permissive WITH CHECK and includes doubles partners", () => {
    expect(sql).toContain('DROP POLICY IF EXISTS "flex_matches side or organizer update"');
    expect(sql).not.toMatch(/WITH CHECK\s*\(\s*true\s*\)/i);
    expect(sql).toContain("flex_matches.partner_a_id");
    expect(sql).toContain("flex_matches.partner_b_id");
  });

  it("guards identifiers and evidence-backed state transitions", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.guard_flex_match_update()");
    expect(sql).toContain("flex_match_protected_fields");
    expect(sql).toContain("flex_match_invalid_transition");
    expect(sql).toContain("flex_match_attendance_not_proven");
    expect(sql).toContain("flex_match_result_not_proven");
  });
});

describe("league team financial privacy", () => {
  it("removes broad reads and captain updates", () => {
    expect(sql).toContain('DROP POLICY IF EXISTS "league_teams readable by signed in"');
    expect(sql).toContain('DROP POLICY IF EXISTS "league_teams captain update own pending"');
    expect(sql).toContain('CREATE POLICY "league_teams captain reads own"');
  });

  it("publishes only an explicit non-financial projection", () => {
    const projection = sql.slice(
      sql.indexOf("CREATE OR REPLACE FUNCTION public.list_public_league_teams"),
      sql.indexOf("CREATE OR REPLACE FUNCTION public.guard_league_team_update"),
    );
    expect(projection).toContain("captain_display_name");
    expect(projection).toContain("captain_avatar_url");
    expect(projection).not.toMatch(
      /payment_method|payment_ref|amount_cents|discount_pct|approved_by/i,
    );
    expect(sql).toContain("league_team_update_forbidden");
  });
});
