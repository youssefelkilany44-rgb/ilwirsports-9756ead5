import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { leagueTier } from "@/lib/competition-format";

describe("T003-001: season close dispatch by format", () => {
  const routeSrc = readFileSync("src/routes/admin.leagues.$leagueId.tsx", "utf8");

  it("imports both closeFlexSeason and closeLeagueSeason", () => {
    expect(routeSrc).toContain("closeFlexSeason");
    expect(routeSrc).toContain("closeLeagueSeason");
  });

  it("passes league format into SeasonRow", () => {
    expect(routeSrc).toMatch(/<SeasonRow[^>]*format=/);
  });

  it("SeasonRow branches close function between flex and team formats", () => {
    // Must select close function based on format / tier
    expect(routeSrc).toMatch(/closeFlexSeason/);
    expect(routeSrc).toMatch(/closeLeagueSeason/);
    expect(routeSrc).toMatch(/leagueTier\([^)]*\)\s*===\s*["']flex["']/);
  });

  it("leagueTier correctly classifies all formats", () => {
    expect(leagueTier("flex_singles")).toBe("flex");
    expect(leagueTier("flex_doubles")).toBe("flex");
    expect(leagueTier("team")).toBe("team");
    expect(leagueTier(null)).toBe("team");
    expect(leagueTier(undefined)).toBe("team");
  });
});
