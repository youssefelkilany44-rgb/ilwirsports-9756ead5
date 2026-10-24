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
  const autoCloseSrc = readFileSync("src/lib/leagues/season-auto-close.server.ts", "utf8");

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
    // C3-E1 re-pin: the close engine moved. runLeagueSeasonClose (leagues.functions.ts) hands back the
    // existing playoff for a completed season (alreadyClosed: true), and the auto-close module reports
    // outcome "already_closed". A second close can still never mint a duplicate playoff bracket.
    const engine = leaguesSrc.slice(leaguesSrc.indexOf("export async function runLeagueSeasonClose"));
    expect(engine).toContain('if (existing?.id && (season as any).status === "completed") {');
    expect(engine).toContain("return { tournamentId: existing.id as string, seeded: 0, alreadyClosed: true };");
    expect(autoCloseSrc).toContain('outcome: "already_closed"');
  });
});
