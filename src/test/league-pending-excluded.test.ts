/**
 * 024 / US2 / T024 — pending or disputed sheets never reach a table or a board.
 *
 * `confirmed` is set only when BOTH captains have signed
 * (20260831070000_league_sheet_confirmation_and_mvp.sql: confirm_league_match_sheet
 * sets `_status := 'confirmed'` only when home_sheet_confirmed_at AND
 * away_sheet_confirmed_at are both set). Staff publish is a different path and
 * does not set it. So "confirmed" is the only state that may feed a table.
 *
 * Standings: recompute_league_standings already counts only
 * COALESCE(sheet_status,'confirmed') = 'confirmed' (20261003108500). Pinned here.
 * Leaders: getSeasonScorers read league_match_events for every fixture in the
 * season, pending ones included. That was the leak; the fixture set is now
 * limited to confirmed sheets before any event is read.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const gate = read("supabase/migrations/20261003108500_team_sheet_standings_gate.sql");
const fns = read("src/lib/league-match-events.functions.ts");
const scorers = fns.slice(fns.indexOf("export const getSeasonScorers"));

describe("standings count only confirmed sheets", () => {
  it("the standings recompute gates every count on a confirmed sheet", () => {
    expect(gate).toContain("COALESCE(f.sheet_status,'confirmed')='confirmed'");
  });

  it("the standings recompute never reads the match events", () => {
    expect(gate).not.toContain("league_match_events");
  });
});

describe("the leaders board reads only confirmed sheets", () => {
  it("narrows the fixtures to confirmed sheets before it reads any event", () => {
    const fixturesAt = scorers.indexOf('.from("league_fixtures")');
    const eventsAt = scorers.indexOf('.from("league_match_events")');
    expect(fixturesAt).toBeGreaterThan(-1);
    expect(eventsAt).toBeGreaterThan(fixturesAt);
    const fixtureQuery = scorers.slice(fixturesAt, eventsAt);
    expect(fixtureQuery).toContain('.or("sheet_status.eq.confirmed,sheet_status.is.null")');
  });

  it("still ranks the confirmed events the same way", () => {
    expect(scorers).toContain("playerLines((rows ?? []) as MatchEvent[])");
  });
});

describe("the leaders board survives a real PostgREST read", () => {
  it("never embeds profiles without an FK; it reads the names separately", () => {
    expect(scorers).not.toMatch(/profiles:profiles/);
    expect(scorers).toContain('.from("profiles")');
    expect(scorers).toContain('.in("id", userIds)');
  });

  it("drops void fixtures before reading any event", () => {
    const fixturesAt = scorers.indexOf('.from("league_fixtures")');
    const eventsAt = scorers.indexOf('.from("league_match_events")');
    const fixtureQuery = scorers.slice(fixturesAt, eventsAt);
    expect(fixtureQuery).toMatch(/\.eq\("status",\s*"played"\)/);
  });
});

describe("the captain sheet survives a real PostgREST read", () => {
  it("listMatchEvents reads the names separately, never through a missing FK", () => {
    const start = fns.indexOf("export const listMatchEvents");
    const end = fns.indexOf("export const getSeasonScorers");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const block = fns.slice(start, end);
    expect(block).not.toMatch(/profiles:profiles/);
    expect(block).toContain('.from("profiles")');
  });
});
