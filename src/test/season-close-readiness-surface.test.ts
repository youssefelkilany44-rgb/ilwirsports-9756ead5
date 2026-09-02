import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-002: shared readiness-gated action surface", () => {
  const fnsSrc = readFileSync("src/lib/season-close-readiness.functions.ts", "utf8");
  const adminRouteSrc = readFileSync("src/routes/admin.leagues.$leagueId.tsx", "utf8");
  const consoleRouteSrc = readFileSync("src/routes/leagues.$leagueId.console.tsx", "utf8");

  it("exports executeSeasonCloseWithReadiness from season-close-readiness.functions.ts", () => {
    expect(fnsSrc).toContain("executeSeasonCloseWithReadiness");
  });

  it("admin.leagues.$leagueId.tsx uses the shared readiness action", () => {
    expect(adminRouteSrc).toContain("executeSeasonCloseWithReadiness");
  });

  it("leagues.$leagueId.console.tsx uses the shared readiness action and readiness query", () => {
    expect(consoleRouteSrc).toContain("getSeasonCloseReadiness");
    expect(consoleRouteSrc).toContain("executeSeasonCloseWithReadiness");
  });
});
