import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-005: season-close existing-final guard idempotency", () => {
  const leaguesSrc = readFileSync("src/lib/leagues.functions.ts", "utf8");
  const flexSrc = readFileSync("src/lib/flex-leagues.functions.ts", "utf8");
  // 2026-09-19: src/lib/season-close-scheduler.server.ts was deliberately
  // removed (commit 75bc3d9ce "remove dead feature islands"); the season-close
  // route now runs src/lib/leagues/season-close.ts. This assertion was
  // repointed at the current implementation rather than deleted, so the
  // duplicate-close guard stays under test.
  const seasonCloseSrc = readFileSync("src/lib/leagues/season-close.ts", "utf8");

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

  it("scheduled runner returns already_closed instead of duplicating the close", () => {
    // Current engine (src/lib/leagues/season-close.ts): a season whose status
    // is already "completed" short-circuits to already_closed and reuses the
    // existing playoff tournament id — a second close can never mint a
    // duplicate playoff bracket.
    expect(seasonCloseSrc).toContain('status: "already_closed"');
    expect(seasonCloseSrc).toContain('if (season.status === "completed")');
    expect(seasonCloseSrc).toContain("playoffTournamentId: existingTourn?.id || null");
  });
});
