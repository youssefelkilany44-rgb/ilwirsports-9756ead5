import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-004: authoritative tie-breaker and qualification copy", () => {
  const leagueRoute = readFileSync("src/routes/leagues.$leagueId.tsx", "utf8");

  it("describes the full authoritative tie-breaker ladder", () => {
    // Contract C3: points -> goal difference -> goals scored -> head-to-head
    expect(leagueRoute).toMatch(/goal difference/i);
    expect(leagueRoute).toMatch(/goals (scored|for)/i);
    expect(leagueRoute).toMatch(/head-to-head/i);
  });

  it("renders qualification explanation for championship playoffs", () => {
    expect(leagueRoute).toMatch(/qualif(y|ication|ied)/i);
    expect(leagueRoute).toMatch(/playoff/i);
  });
});
