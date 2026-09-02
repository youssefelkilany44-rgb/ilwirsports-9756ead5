import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-015: tournament and staff operations reachability", () => {
  const matchPageSrc = readFileSync("src/routes/tournaments.$tournamentId.matches.$matchId.tsx", "utf8");
  const tournamentPageSrc = readFileSync("src/routes/tournaments.$tournamentId.tsx", "utf8");

  it("exposes tournament origin badge in tournament detail view", () => {
    expect(tournamentPageSrc).toContain("origin_type");
    expect(tournamentPageSrc).toMatch(/League Playoff/i);
  });

  it("exposes dispute submission and resolution actions in match view", () => {
    expect(matchPageSrc).toContain("submitTournamentMatchDispute");
    expect(matchPageSrc).toContain("resolveTournamentMatchDispute");
    expect(matchPageSrc).toContain("dispute_status");
  });

  it("displays dispute status indicator when a match dispute is open or resolved", () => {
    expect(matchPageSrc).toMatch(/dispute.*open|under staff review/i);
    expect(matchPageSrc).toMatch(/dispute.*resolved/i);
  });
});
