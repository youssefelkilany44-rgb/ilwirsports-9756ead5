import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-011: tournament origin contract and wiring", () => {
  const migration = readFileSync("supabase/migrations/20260903020600_tournament_origin.sql", "utf8");
  const tournamentFns = readFileSync("src/lib/tournaments.functions.ts", "utf8");
  const leagueFns = readFileSync("src/lib/leagues.functions.ts", "utf8");
  const flexFns = readFileSync("src/lib/flex-leagues.functions.ts", "utf8");

  it("migration adds origin_type column with direct and league_playoff values", () => {
    expect(migration).toContain("origin_type");
    expect(migration).toContain("'direct'");
    expect(migration).toContain("'league_playoff'");
    expect(migration).toContain("league_season_id");
  });

  it("createTournament supports explicit origin_type and defaults to direct", () => {
    expect(tournamentFns).toContain("origin_type");
    expect(tournamentFns).toMatch(/origin_type:.*default\(["']direct["']\)/);
  });

  it("closeLeagueSeason wires tournament origin_type to league_playoff", () => {
    expect(leagueFns).toContain('origin_type: "league_playoff"');
    expect(leagueFns).toContain("league_season_id: data.season_id");
  });

  it("closeFlexSeason wires tournament origin_type to league_playoff", () => {
    expect(flexFns).toContain('origin_type: "league_playoff"');
    expect(flexFns).toContain("league_season_id: data.season_id");
  });
});
