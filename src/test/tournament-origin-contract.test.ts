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

  it("team close has no tournament writer until the atomic database path is available", () => {
    const start = leagueFns.indexOf("export async function runLeagueSeasonClose(");
    const end = leagueFns.indexOf("/* --- getMyLeagueRegistration", start);
    const engine = leagueFns.slice(start, end);
    const pauseAt = engine.indexOf("throwTeamClosePaused();");
    expect(pauseAt).toBeGreaterThan(-1);
    expect(engine.indexOf('origin_type: "league_playoff"', pauseAt)).toBeGreaterThan(pauseAt);
    expect(engine.indexOf(".insert(", pauseAt)).toBeGreaterThan(pauseAt);
  });

  it("closeFlexSeason wires tournament origin_type to league_playoff", () => {
    expect(flexFns).toContain('origin_type: "league_playoff"');
    expect(flexFns).toContain("league_season_id: data.season_id");
  });
});
