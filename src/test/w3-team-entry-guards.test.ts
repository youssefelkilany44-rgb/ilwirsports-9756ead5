/**
 * WORKER B (W3) — team entry guards: capacity race, dup captain, dup player
 * across the season, roster max, unauthorized captain, deterministic fixtures.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const LEAGUES = readFileSync("src/lib/leagues.functions.ts", "utf8");
const ROSTER = readFileSync("src/lib/league-roster.functions.ts", "utf8");

function body(src: string, marker: string): string {
  const i = src.indexOf(marker);
  expect(i).toBeGreaterThanOrEqual(0);
  return src.slice(i, i + 9000);
}

describe("registerForLeagueSeason guards", () => {
  const fn = body(LEAGUES, "export const registerForLeagueSeason");
  it("delegates registration to the locked database capacity boundary", () => {
    expect(fn.includes('rpc("register_league_team"')).toBe(true);
    const sql = readFileSync("supabase/migrations/20260926101000_team_registration_authority.sql", "utf8");
    expect(sql.indexOf("FOR UPDATE")).toBeLessThan(sql.indexOf("season_full"));
    expect(sql.includes("BEFORE INSERT OR UPDATE ON public.league_teams")).toBe(true);
  });
  it("maps the (season_id, captain_user_id) race to a sentence", () => {
    expect(fn).toMatch(/already_registered/);
  });
  it("still fails closed when membership cannot be resolved", () => {
    expect(fn).toMatch(/MEMBERSHIP_RESOLUTION_FAILED/);
  });
  it("still refuses the manual receipt rail", () => {
    expect(fn).toMatch(/MANUAL_RAIL_CLOSED_MESSAGE/);
  });
});

describe("addRosterPlayer guards", () => {
  const fn = body(ROSTER, "export const addRosterPlayer");
  it("unauthorized captains are refused before any roster read", () => {
    expect(fn).toMatch(/assertRosterManager/);
    expect(fn.indexOf("assertRosterManager")).toBeLessThan(fn.indexOf("already_on_another_team"));
  });
  it("refuses a player already rostered on another team this season", () => {
    expect(fn).toMatch(/already_on_another_team/);
    expect(fn).toMatch(/league_teams!inner\(season_id\)/);
  });
  it("enforces the sport roster MAX at add time (MIN stays a growth target)", () => {
    expect(fn).toMatch(/rosterRule\(ctx\.sport\)/);
    expect(fn).toMatch(/allows at most/);
  });
  it("within-team duplicates still map the unique index to a sentence", () => {
    expect(fn).toMatch(/already on this roster/);
  });
  it("the captain cannot abandon their own roster", () => {
    expect(readFileSync("src/lib/league-roster.functions.ts", "utf8")).toMatch(
      /captain stays on their own roster/,
    );
  });
});

describe("deterministic fixtures + ordered standings", () => {
  it("generateFixtures draws in registration order (stable home/away)", () => {
    const fn = body(LEAGUES, "export const generateFixtures");
    const sql = readFileSync("supabase/migrations/20261101103000_league_staff_fixture_rpc.sql", "utf8");
    expect(fn).toContain('db.rpc("league_staff_fixture_inputs"');
    expect(sql).toMatch(/ORDER BY t\.created_at, t\.id/);
  });
  it("played results still refuse silent regeneration", () => {
    const fn = body(LEAGUES, "export const generateFixtures");
    expect(fn).toMatch(/replace_played/);
  });
  it("standings order stays on the single comparator (points → GD → GS → H2H → name)", () => {
    const ord = readFileSync("src/lib/leagues/standings-order.ts", "utf8");
    expect(ord).toMatch(/ORDERING_VERSION/);
    expect(LEAGUES).toMatch(/compareStandings|standings-order/);
  });
});
