import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildHeadToHeadIndex, compareStandings, type StandingRow } from "@/lib/leagues/standings-order";

/**
 * S-Z29 follow-up. The head-to-head index shipped filtering on `status === "completed"`
 * while every caller queries `.eq("status", "played")`, so the index was empty at all
 * five call sites and the tie-breaker the league page advertises never ran.
 *
 * The original test passed because it hand-fed "completed" rows. A helper must be fed
 * the value the database actually stores, or the test is only testing itself.
 */
describe("S-Z29: head-to-head uses the status the database really stores", () => {
  const PLAYED = {
    home_team_id: "t-alpha",
    away_team_id: "t-zulu",
    home_score: 0,
    away_score: 1,
    status: "played" as const,
  };

  it("builds a non-empty index from status 'played' - the value every caller queries", () => {
    const h2h = buildHeadToHeadIndex([PLAYED]);
    expect(h2h["t-zulu"]?.["t-alpha"]).toBe(3);
    expect(h2h["t-alpha"]?.["t-zulu"]).toBe(0);
  });

  it("still accepts 'completed', which also appears in the migrations", () => {
    const h2h = buildHeadToHeadIndex([{ ...PLAYED, status: "completed" }]);
    expect(h2h["t-zulu"]?.["t-alpha"]).toBe(3);
  });

  it("NEGATIVE CONTROL: a scheduled fixture contributes nothing", () => {
    const h2h = buildHeadToHeadIndex([
      { ...PLAYED, status: "scheduled", home_score: null, away_score: null },
    ]);
    expect(Object.keys(h2h)).toHaveLength(0);
  });

  it("a 'played' away win decides a tie the other rules cannot", () => {
    const zulu: StandingRow = {
      team_id: "t-zulu",
      points: 10,
      goals_for: 12,
      goals_against: 6,
      name: "Zulu FC",
    };
    const alpha: StandingRow = {
      team_id: "t-alpha",
      points: 10,
      goals_for: 12,
      goals_against: 6,
      name: "Alpha United",
    };
    const h2h = buildHeadToHeadIndex([PLAYED]);

    // Alphabetical without the index; the away win wins with it.
    expect([zulu, alpha].sort((a, b) => compareStandings(a, b)).map((t) => t.team_id)).toEqual([
      "t-alpha",
      "t-zulu",
    ]);
    expect([zulu, alpha].sort((a, b) => compareStandings(a, b, h2h)).map((t) => t.team_id)).toEqual([
      "t-zulu",
      "t-alpha",
    ]);
  });

  it("the admin team close delegates its standings to the canonical engine", () => {
    // C3-E: admin_close_season delegates to runLeagueSeasonClose. R028-16 keeps that engine
    // read-only until it can rank and seed inside one database transaction.
    const src = readFileSync("src/lib/mcp/tools/admin-close-season.ts", "utf8");
    expect(src).toContain("runLeagueSeasonClose(");
    expect(src).not.toMatch(/compareStandings\(|buildHeadToHeadIndex\(/);
  });

  it("team close retains versioned fixture ranking and stops before all writes", () => {
    const src = readFileSync("src/lib/leagues.functions.ts", "utf8");
    const start = src.indexOf("export async function runLeagueSeasonClose(");
    const end = src.indexOf("/* --- getMyLeagueRegistration", start);
    const engine = src.slice(start, end);
    const pauseAt = engine.indexOf("throwTeamClosePaused();");
    expect(engine).toContain('.from("league_fixtures")');
    expect(engine).toContain("buildHeadToHeadIndex(fixtures)");
    expect(engine).toContain("ORDERING_VERSION_V2");
    expect(engine).toContain("The season tie-break does not give a consistent ranking");
    expect(engine.indexOf("const version = season.tiebreak_version")).toBeLessThan(pauseAt);
    expect(engine.indexOf(".insert(", pauseAt)).toBeGreaterThan(pauseAt);
    expect(engine.indexOf(".update(", pauseAt)).toBeGreaterThan(pauseAt);
  });

  it("every caller's query status is one this helper accepts", () => {
    // season-close.ts is only the organizer notification since the engines were consolidated (C3-E1),
    // so it no longer reads fixtures. The engine that does is leagues.functions.ts.
    const callers = [
      "src/lib/mcp/tools/admin-standings-review.ts",
      "src/routes/leagues.$leagueId.tsx",
    ];
    const accepted = ["played", "completed"];
    for (const file of callers) {
      const src = readFileSync(file, "utf8");
      const statuses = [...src.matchAll(/\.eq\("status", "([a-z_]+)"\)/g)].map((m) => m[1]);
      const fixtureStatuses = statuses.filter((s) => accepted.includes(s));
      expect(
        fixtureStatuses.length,
        `${file} queries fixture statuses [${statuses.join(", ")}] and none is accepted by buildHeadToHeadIndex`,
      ).toBeGreaterThan(0);
    }
  });
});
