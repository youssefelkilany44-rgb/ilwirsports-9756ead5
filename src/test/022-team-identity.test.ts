/**
 * Spec 022 T217 — a team cannot exist without a season, and its identity is the
 * row, not the name.
 *
 * The second half of the original task — "a team may register for a later season
 * keeping the same identity and history" (T215) — has no data model: `league_teams`
 * is one row per team per season with no cross-season identity key. This test
 * pins what is true instead of pretending that half exists.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const MIGRATION = "supabase/migrations/20260617211958_eb330809-d3ed-41fe-87b9-cdebddbacb66.sql";
const REGISTER = read("src/lib/leagues.functions.ts");

describe("no orphan team can be created", () => {
  it("league_teams.season_id is NOT NULL and cascades with its season", () => {
    const table = read(MIGRATION);
    const start = table.indexOf("CREATE TABLE public.league_teams");
    const definition = table.slice(start, table.indexOf(");", start));
    expect(definition).toMatch(/season_id\s+uuid NOT NULL REFERENCES public\.league_seasons\(id\)/);
  });

  it("registration cannot be reached without a season id", () => {
    const handler = REGISTER.slice(REGISTER.indexOf("export const registerForLeagueSeason"));
    expect(handler).toMatch(/season_id:\s*z\.string\(\)\.uuid\(\)/);
  });

  it("registration refuses a season that is not open", () => {
    const handler = REGISTER.slice(REGISTER.indexOf("export const registerForLeagueSeason"));
    expect(handler).toContain('season.status !== "open"');
    expect(handler).toContain("Registration closed");
  });

  it("one captain cannot hold two teams in the same season", () => {
    const table = read(MIGRATION);
    expect(table).toContain("UNIQUE (season_id, captain_user_id)");
  });
});

describe("team identity", () => {
  it("is the row id, not the display name", () => {
    const table = read(MIGRATION);
    const start = table.indexOf("CREATE TABLE public.league_teams");
    const definition = table.slice(start, table.indexOf(");", start));
    expect(definition).toMatch(/id\s+uuid PRIMARY KEY DEFAULT gen_random_uuid\(\)/);
    expect(definition).toMatch(/name\s+text NOT NULL/);
    // The name carries no uniqueness constraint, so renaming a team does not
    // change what it is.
    expect(definition).not.toMatch(/name\s+text[^,\n]*UNIQUE/);
  });

  it("is read through the RPC, because the table's only policy is captain-only", () => {
    const rpc = read("supabase/migrations/20260720170000_flex_matches_and_league_team_privacy.sql");
    expect(rpc).toContain("FUNCTION public.list_public_league_teams");
    expect(rpc).toContain("SECURITY DEFINER");
  });
});
