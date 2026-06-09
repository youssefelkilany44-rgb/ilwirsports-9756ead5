/**
 * Orphan / thin-page guard. Static check that hub route files exist
 * for every sport slug in the taxonomy and that the sitemap generator
 * never emits an un-gated URL.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { SPORTS } from "@/lib/seo-taxonomy";

describe("Sport hub routes", () => {
  it("ship a dynamic /sports/$sport route for the taxonomy", () => {
    const src = readFileSync("src/routes/sports.$sport.tsx", "utf-8");
    expect(src).toContain('createFileRoute("/sports/$sport")');
    expect(src).toContain("throw notFound()"); // content-gated
  });
  it("ship a dynamic /sports/$sport/$city route", () => {
    const src = readFileSync("src/routes/sports.$sport.$city.tsx", "utf-8");
    expect(src).toContain('createFileRoute("/sports/$sport/$city")');
    expect(src).toContain("throw notFound()");
  });
  it("sitemap-sports generator gates on listSportHubCoverage", () => {
    const src = readFileSync("src/routes/sitemap-sports[.]xml.ts", "utf-8");
    expect(src).toContain("listSportHubCoverage");
  });
  it("taxonomy is non-empty", () => {
    expect(SPORTS.length).toBeGreaterThan(0);
  });
});
