import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-004: authoritative tie-breaker and qualification copy", () => {
  // Collapse whitespace before matching. JSX wraps prose across lines, so the
  // rendered sentence "Goal Difference" is split by a line break in the source
  // and a raw substring match fails on a formatting change while the copy is
  // intact and on screen. Normalise, then assert the words.
  // [^!-~] is "any character outside printable ASCII" - spaces, tabs and newlines -
  // so this collapses JSX line wrapping without needing an escape sequence.
  const leagueRoute = readFileSync("src/routes/leagues.$leagueId.tsx", "utf8").replace(
    /[^!-~]+/g,
    " ",
  );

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
