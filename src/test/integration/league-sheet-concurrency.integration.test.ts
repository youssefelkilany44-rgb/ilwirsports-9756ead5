import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const sql = read("supabase/migrations/20260901020000_concurrency_and_season_integrity.sql");

function functionBody(source: string, name: string): string {
  const start = source.indexOf(`FUNCTION public.${name}`);
  expect(start, `missing ${name}`).toBeGreaterThan(-1);
  const after = source.slice(start);
  const end = after.indexOf("\nCREATE OR REPLACE FUNCTION public.");
  return end === -1 ? after : after.slice(0, end);
}

describe("league-sheet concurrent captain confirmation", () => {
  const confirm = functionBody(sql, "confirm_league_match_sheet");

  it("locks the fixture before reading either signature", () => {
    expect(confirm).toMatch(
      /SELECT home_team_id, away_team_id, sheet_status, home_sheet_confirmed_at, away_sheet_confirmed_at[\s\S]*FROM public\.league_fixtures WHERE id = _fixture_id FOR UPDATE;/,
    );
  });

  it("preserves both timestamps and confirms only after both captains sign", () => {
    expect(confirm).toContain("_home_at := COALESCE(_home_at, _now)");
    expect(confirm).toContain("_away_at := COALESCE(_away_at, _now)");
    expect(confirm).toContain("IF _home_at IS NOT NULL AND _away_at IS NOT NULL THEN");
    expect(confirm).toContain("_status := 'confirmed';");
  });
});
