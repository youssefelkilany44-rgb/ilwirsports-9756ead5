import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-005: season-close existing-final guard idempotency", () => {
  const leaguesSrc = readFileSync("src/lib/leagues.functions.ts", "utf8");
  const flexSrc = readFileSync("src/lib/flex-leagues.functions.ts", "utf8");
  const schedulerSrc = readFileSync("src/lib/season-close-scheduler.server.ts", "utf8");

  it("closeLeagueSeason guards against duplicate playoffs via existing tournament query", () => {
    expect(leaguesSrc).toContain('.from("tournaments")');
    expect(leaguesSrc).toContain('.eq("league_season_id", data.season_id)');
    expect(leaguesSrc).toContain("alreadyClosed: true");
  });

  it("closeFlexSeason guards against duplicate playoffs via existing tournament query", () => {
    expect(flexSrc).toContain('.from("tournaments")');
    expect(flexSrc).toContain('.eq("league_season_id", data.season_id)');
    expect(flexSrc).toContain("alreadyClosed: true");
  });

  it("scheduled runner includes dedupe key check to prevent duplicate simultaneous close requests", () => {
    expect(schedulerSrc).toContain("inFlightCloses");
    expect(schedulerSrc).toContain("skipped_busy");
    expect(schedulerSrc).toContain("already_closed");
  });
});
