import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * /discover shipped a "Popular cities" card labelled Kuala Lumpur that linked
 * /sports/guide (site-checks, 14 Dec 2026). The city came from an article row
 * whose sport_slug is "guide"; sportCityPath could not resolve it and the
 * builder fell back to `/sports/${sportForLink}`, which no route serves.
 */
describe("popular city rails never fall back to a fabricated sport hub", () => {
  const source = readFileSync("src/lib/discovery-rails.functions.ts", "utf8");

  it("does not build /sports/<unknown-sport> as a fallback", () => {
    expect(source).not.toContain("?? `/sports/${sportForLink}`");
  });

  it("drops a city pair whose sport does not resolve", () => {
    expect(source).toContain("const href = sportCityPath(sportForLink, c.name, countryForLink);");
    expect(source).toContain("if (!href) return null;");
  });

  it("still filters every rail link through keepServedLink", () => {
    expect(source).toContain(".filter((l) => keepServedLink(l, SPORTS.map((s) => s.slug)))");
  });
});
