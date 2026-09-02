import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

describe("T013 & T014: Information Architecture — Participation Before Administration", () => {
  const competitionsSrc = readFileSync("src/components/clubs/detail/Competitions.tsx", "utf8");
  const manageSrc = readFileSync("src/routes/clubs_.$clubId.manage.tsx", "utf8");

  it("T013: proves participation precedes administration in Competitions (FR-004, FR-005)", () => {
    const leaguesIndex = competitionsSrc.indexOf("Leagues organized by club");
    const runTournamentIndex = competitionsSrc.indexOf("Run tournament");

    expect(leaguesIndex).toBeGreaterThan(0);
    expect(runTournamentIndex).toBeGreaterThan(0);

    // NEGATIVE CONTROL: Organiser controls must NOT appear before participation content
    expect(leaguesIndex).toBeLessThan(runTournamentIndex);

    // FR-005: Organiser controls must be explicitly labelled and grouped
    expect(competitionsSrc).toContain("Organiser controls");
  });

  it("T014: proves all 4 manage console tabs contain a one-line purpose statement (FR-013)", () => {
    const tabs = ["members", "earnings", "compete", "settings"];

    for (const tab of tabs) {
      const tabPattern = new RegExp(`<TabsContent\\s+value=["']${tab}["'][\\s\\S]*?<p\\s+className=["'][^"']*text-xs[^"']*text-mist[^"']*["']>([\\s\\S]*?)<\\/p>`);
      const match = manageSrc.match(tabPattern);
      expect(match, `Manage tab '${tab}' missing one-line purpose statement`).not.toBeNull();
      expect(match![1].trim().length).toBeGreaterThan(15);
    }
  });
});
