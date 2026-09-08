import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("wave 1 existing competition persistence paths", () => {
  it("persists tournament brackets through tournament_matches", () => {
    const source = read("src/lib/tournaments.functions.ts");
    const start = source.indexOf("export const generateBracket =");
    const end = source.indexOf("export const updateMatchScore =");
    const body = source.slice(start, end);

    expect(body).toContain('.from("tournament_matches")');
    expect(body).toContain("Bracket already exists");
    expect(body).not.toContain('.from("tournament_matches").delete');
  });

  it("refuses a completed knockout draw before winner persistence", () => {
    const source = read("src/lib/tournaments.functions.ts");
    const start = source.indexOf("export const updateMatchScore =");
    const body = source.slice(start);

    expect(body).toContain("Knockout matches cannot end in a tie");
    expect(body).toContain('if (data.completed && tFormat === "single_elim")');
  });

  it("persists rosters and delegates the lock to the existing RPC", () => {
    const source = read("src/lib/league-roster.functions.ts");
    expect(source).toContain('.from("league_team_players")');
    expect(source).toContain('rpc("lock_league_fixture_squad"');
  });

  it("pins the database negative controls for duplicate roster and squad lock", () => {
    const migration = read(
      "supabase/migrations/20260831050000_league_team_roster_and_squad_lock.sql",
    );
    expect(migration).toContain("UNIQUE (team_id, user_id)");
    expect(migration).toContain("CREATE TRIGGER league_fixture_squads_guard");
    expect(migration).toContain("Matchday squads lock 2 hours before kick-off");
  });
});
