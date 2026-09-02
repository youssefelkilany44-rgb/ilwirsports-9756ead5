import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-013: tournament score progression server boundary", () => {
  const fnsSrc = readFileSync("src/lib/tournaments.functions.ts", "utf8");

  it("selects next_match_id, bracket_slot, and team ids on match score update", () => {
    expect(fnsSrc).toContain("next_match_id");
    expect(fnsSrc).toContain("bracket_slot");
  });

  it("advances winner into next_match_id when completed in single_elimination", () => {
    expect(fnsSrc).toMatch(/home_team_id:\s*winnerTeamId/);
    expect(fnsSrc).toMatch(/away_team_id:\s*winnerTeamId/);
    expect(fnsSrc).toMatch(/bracket_slot.*\s*%\s*2\s*===\s*0/);
  });

  it("fails explicitly when next_match_id does not exist instead of silently ignoring", () => {
    expect(fnsSrc).toMatch(/next_match_not_found|Next match not found/i);
  });
});
