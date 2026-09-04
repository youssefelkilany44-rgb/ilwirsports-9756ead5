import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("S-X07: Tournament card badges collision resilience at narrow widths", () => {
  const tournamentsIndexSrc = readFileSync(
    resolve(process.cwd(), "src/routes/tournaments.index.tsx"),
    "utf8",
  );

  it("groups status badge and ClubAffiliationBadge into a flex-wrap container", () => {
    expect(tournamentsIndexSrc).toContain("flex flex-wrap items-center justify-end gap-1.5 shrink-0");
  });

  it("gives the left column min-w-0 flex-1 truncate to prevent overflow into badges", () => {
    expect(tournamentsIndexSrc).toContain("min-w-0 flex-1");
    expect(tournamentsIndexSrc).toContain("font-semibold truncate");
  });

  it("formats tournament start date with Asia/Kuala_Lumpur timezone", () => {
    expect(tournamentsIndexSrc).toContain('timeZone: "Asia/Kuala_Lumpur"');
  });

  describe("NEGATIVE CONTROL", () => {
    it("fails if badges are direct siblings in an ungapped justify-between row", () => {
      const isUngrouped = tournamentsIndexSrc.includes(
        '<div className="flex items-center justify-between">\n              <div>\n                <div className="font-semibold">{t.name}</div>'
      );
      expect(isUngrouped).toBe(false);
    });
  });
});
