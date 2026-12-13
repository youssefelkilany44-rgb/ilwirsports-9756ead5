import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { getSport } from "@/lib/seo-taxonomy";

/**
 * /blog's "By sport" chips linked /sports/guide, because the journal counts
 * group article rows by their free-text sport_slug and one cluster is "guide".
 * Only sports with a hub get a chip now.
 */
describe("journal sport chips only link sports that have a hub", () => {
  const source = readFileSync("src/routes/blog.index.tsx", "utf8");

  it("filters the chip list through getSport", () => {
    expect(source).toContain("counts.sports.filter((sport) => Boolean(getSport(sport.slug)))");
  });

  it("knows which slugs are real sports", () => {
    expect(getSport("football")).toBeTruthy();
    expect(getSport("badminton")).toBeTruthy();
    expect(getSport("guide")).toBeFalsy();
  });
});
